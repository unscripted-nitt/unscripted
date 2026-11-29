package com.unscriptednitt.app;

import android.annotation.SuppressLint;
import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.ImageFormat;
import android.hardware.camera2.CameraCaptureSession;
import android.hardware.camera2.CameraCharacteristics;
import android.hardware.camera2.CameraDevice;
import android.hardware.camera2.CameraManager;
import android.hardware.camera2.CaptureRequest;
import android.hardware.camera2.params.StreamConfigurationMap;
import android.media.Image;
import android.media.ImageReader;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.Looper;
import android.util.Range;
import android.util.Size;

import androidx.annotation.NonNull;

import com.google.mlkit.common.MlKitException;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.face.Face;
import com.google.mlkit.vision.face.FaceDetection;
import com.google.mlkit.vision.face.FaceDetector;
import com.google.mlkit.vision.face.FaceDetectorOptions;

import java.util.Collections;
import java.util.List;

/**
 * Which way the player is facing, for the Arena's Living Audience.
 *
 * Uses the front camera at a small size and its lowest frame rate, checks about
 * five frames a second with ML Kit (on the phone, nothing is saved or sent), and
 * stops completely when the round ends. No preview is shown and no photos are taken.
 *
 * Threading: camera callbacks run on a background thread; everything that touches
 * the detector, the reader or the listener runs on the main thread, so stopping
 * never frees an image that ML Kit is still reading.
 */
final class ArenaFace {

    interface Listener {
        void onFace(boolean present, float yaw, float pitch, float smile);
        /** "downloading" while Google Play services fetches the face model (keeps trying). */
        void onStatus(String status);
        /** The camera or the face model can't be used; the game carries on voice-only. */
        void onError(String why);
    }

    private static final long CHECK_EVERY_MS = 190;
    private static final long GIVE_UP_DOWNLOAD_MS = 60_000;

    private final Context context;
    private final Listener listener;
    private final Handler main = new Handler(Looper.getMainLooper());
    private HandlerThread thread;
    private volatile CameraDevice device;
    private volatile CameraCaptureSession session;
    private ImageReader reader;
    private FaceDetector detector;
    private int rotation = 270;
    private volatile boolean running = false;
    private boolean busy = false;          // main thread only
    private volatile long nextAt = 0;
    private int failures = 0;              // main thread only
    private long downloadingSince = 0;     // main thread only

    ArenaFace(Context context, Listener listener) {
        this.context = context.getApplicationContext();
        this.listener = listener;
    }

    private static FaceDetector newDetector() {
        return FaceDetection.getClient(new FaceDetectorOptions.Builder()
                .setPerformanceMode(FaceDetectorOptions.PERFORMANCE_MODE_FAST)
                .setClassificationMode(FaceDetectorOptions.CLASSIFICATION_MODE_ALL)
                .setLandmarkMode(FaceDetectorOptions.LANDMARK_MODE_NONE)
                .setContourMode(FaceDetectorOptions.CONTOUR_MODE_NONE)
                .setMinFaceSize(0.15f)
                .build());
    }

    /**
     * Runs the detector once on a blank image so Google Play services fetches the
     * face model in the background (only needed once per phone). No camera used.
     */
    static void warmUp() {
        try {
            final FaceDetector d = newDetector();
            Bitmap blank = Bitmap.createBitmap(64, 64, Bitmap.Config.ARGB_8888);
            d.process(InputImage.fromBitmap(blank, 0)).addOnCompleteListener(t -> {
                try { d.close(); } catch (Exception ignored) { /* closing */ }
            });
        } catch (Throwable ignored) {
            // Play services missing or too old: the game runs voice-only.
        }
    }

    /** Opens the front camera. Calls onStarted or onFailed on the main thread. */
    @SuppressLint("MissingPermission")
    void start(Runnable onStarted, Runnable onFailed) {
        if (running) { onStarted.run(); return; }
        try {
            CameraManager cm = (CameraManager) context.getSystemService(Context.CAMERA_SERVICE);
            if (cm == null) { onFailed.run(); return; }
            String id = null;
            CameraCharacteristics chars = null;
            for (String cid : cm.getCameraIdList()) {
                CameraCharacteristics c = cm.getCameraCharacteristics(cid);
                Integer facing = c.get(CameraCharacteristics.LENS_FACING);
                if (facing != null && facing == CameraCharacteristics.LENS_FACING_FRONT) { id = cid; chars = c; break; }
            }
            if (id == null) { onFailed.run(); return; }
            Integer sensor = chars.get(CameraCharacteristics.SENSOR_ORIENTATION);
            rotation = sensor == null ? 270 : sensor;
            Size size = smallSize(chars);
            final Range<Integer> fps = lowestFps(chars);

            detector = newDetector();
            thread = new HandlerThread("arena-camera");
            thread.start();
            final Handler handler = new Handler(thread.getLooper());
            final ImageReader rd = ImageReader.newInstance(size.getWidth(), size.getHeight(), ImageFormat.YUV_420_888, 2);
            reader = rd;
            rd.setOnImageAvailableListener(this::onImage, handler);
            running = true;
            failures = 0;
            downloadingSince = 0;

            cm.openCamera(id, new CameraDevice.StateCallback() {
                @Override
                public void onOpened(@NonNull CameraDevice d) {
                    device = d;
                    // Re-check after publishing: stop() on the main thread either sees
                    // this device or we see running == false (both volatile).
                    if (!running) { device = null; safeClose(d); return; }
                    try {
                        d.createCaptureSession(Collections.singletonList(rd.getSurface()), new CameraCaptureSession.StateCallback() {
                            @Override
                            public void onConfigured(@NonNull CameraCaptureSession s) {
                                session = s;
                                if (!running) { session = null; safeClose(s); return; }
                                try {
                                    CaptureRequest.Builder b = d.createCaptureRequest(CameraDevice.TEMPLATE_PREVIEW);
                                    b.addTarget(rd.getSurface());
                                    if (fps != null) b.set(CaptureRequest.CONTROL_AE_TARGET_FPS_RANGE, fps);
                                    s.setRepeatingRequest(b.build(), null, handler);
                                    main.post(onStarted);
                                } catch (Exception e) {
                                    fail(onFailed);
                                }
                            }

                            @Override
                            public void onConfigureFailed(@NonNull CameraCaptureSession s) {
                                fail(onFailed);
                            }
                        }, handler);
                    } catch (Exception e) {
                        fail(onFailed);
                    }
                }

                @Override
                public void onDisconnected(@NonNull CameraDevice d) {
                    // Another app took the camera.
                    safeClose(d);
                    if (running) main.post(() -> { stop(); listener.onError("camera"); });
                }

                @Override
                public void onError(@NonNull CameraDevice d, int error) {
                    safeClose(d);
                    fail(onFailed);
                }
            }, handler);
        } catch (Exception e) {
            stop();
            onFailed.run();
        }
    }

    private void fail(Runnable onFailed) {
        main.post(() -> {
            boolean wasRunning = running;
            stop();
            if (wasRunning) onFailed.run();
        });
    }

    /** Camera thread: keeps only the newest frame and hands it to the main thread. */
    private void onImage(ImageReader r) {
        Image img;
        try { img = r.acquireLatestImage(); } catch (Exception e) { return; }
        if (img == null) return;
        long now = System.currentTimeMillis();
        if (!running || now < nextAt) { img.close(); return; }
        nextAt = now + CHECK_EVERY_MS;
        final Image frame = img;
        if (!main.post(() -> process(frame))) frame.close();
    }

    /** Main thread. */
    private void process(Image frame) {
        if (!running || busy || detector == null) { closeQuietly(frame); return; }
        busy = true;
        try {
            detector.process(InputImage.fromMediaImage(frame, rotation))
                    .addOnSuccessListener(this::report)
                    .addOnFailureListener(this::onDetectFailed)
                    .addOnCompleteListener(t -> {
                        closeQuietly(frame);
                        busy = false;
                        if (!running) releaseDetectorAndReader();
                    });
        } catch (Exception e) {
            closeQuietly(frame);
            busy = false;
            if (!running) releaseDetectorAndReader();
        }
    }

    private void onDetectFailed(Exception e) {
        if (!running) return;
        boolean downloading = (e instanceof MlKitException && ((MlKitException) e).getErrorCode() == MlKitException.UNAVAILABLE)
                || String.valueOf(e.getMessage()).toLowerCase().contains("download");
        if (downloading) {
            long now = System.currentTimeMillis();
            if (downloadingSince == 0) {
                downloadingSince = now;
                listener.onStatus("downloading");
            } else if (now - downloadingSince > GIVE_UP_DOWNLOAD_MS) {
                stop();
                listener.onError("download");
                return;
            }
            nextAt = now + 1500; // check again shortly, without busy-looping
            return;
        }
        if (++failures >= 3) {
            stop();
            listener.onError("model");
        }
    }

    private void report(List<Face> faces) {
        if (!running) return;
        failures = 0;
        if (downloadingSince != 0) { downloadingSince = 0; listener.onStatus("ready"); }
        if (faces == null || faces.isEmpty()) {
            listener.onFace(false, 0f, 0f, 0f);
            return;
        }
        Face best = faces.get(0);
        for (Face f : faces) if (f.getBoundingBox().width() > best.getBoundingBox().width()) best = f;
        Float smileP = best.getSmilingProbability();
        listener.onFace(true, best.getHeadEulerAngleY(), best.getHeadEulerAngleX(), smileP == null ? 0f : smileP);
    }

    /** Releases the camera at once (call on the main thread). Safe to call more than once. */
    void stop() {
        running = false;
        CameraCaptureSession s = session;
        CameraDevice d = device;
        session = null;
        device = null;
        if (s != null) safeClose(s);
        if (d != null) safeClose(d);
        if (thread != null) { thread.quitSafely(); thread = null; }
        // If ML Kit is still reading a frame, the reader is released when it finishes.
        if (!busy) releaseDetectorAndReader();
    }

    private void releaseDetectorAndReader() {
        ImageReader r = reader;
        FaceDetector det = detector;
        reader = null;
        detector = null;
        try { if (r != null) r.close(); } catch (Exception ignored) { /* closing */ }
        try { if (det != null) det.close(); } catch (Exception ignored) { /* closing */ }
    }

    private static void safeClose(CameraDevice d) {
        try { d.close(); } catch (Exception ignored) { /* closing */ }
    }

    private static void safeClose(CameraCaptureSession s) {
        try { s.close(); } catch (Exception ignored) { /* closing */ }
    }

    private static void closeQuietly(Image img) {
        try { img.close(); } catch (Exception ignored) { /* already closed */ }
    }

    /** The smallest YUV size at least 640 px wide (enough pixels for a face at arm's length). */
    private static Size smallSize(CameraCharacteristics chars) {
        Size fallback = new Size(640, 480);
        StreamConfigurationMap map = chars.get(CameraCharacteristics.SCALER_STREAM_CONFIGURATION_MAP);
        if (map == null) return fallback;
        Size[] sizes = map.getOutputSizes(ImageFormat.YUV_420_888);
        if (sizes == null || sizes.length == 0) return fallback;
        Size pick = null;
        Size largest = sizes[0];
        for (Size s : sizes) {
            long area = (long) s.getWidth() * s.getHeight();
            if (area > (long) largest.getWidth() * largest.getHeight()) largest = s;
            if (Math.max(s.getWidth(), s.getHeight()) < 640) continue;
            if (pick == null || area < (long) pick.getWidth() * pick.getHeight()) pick = s;
        }
        return pick != null ? pick : largest;
    }

    /** The lowest steady frame rate the camera offers (saves battery). */
    private static Range<Integer> lowestFps(CameraCharacteristics chars) {
        Range<Integer>[] ranges = chars.get(CameraCharacteristics.CONTROL_AE_AVAILABLE_TARGET_FPS_RANGES);
        if (ranges == null || ranges.length == 0) return null;
        Range<Integer> pick = null;
        for (Range<Integer> r : ranges) {
            if (r.getUpper() < 10) continue;
            if (pick == null || r.getUpper() < pick.getUpper() || (r.getUpper().equals(pick.getUpper()) && r.getLower() < pick.getLower())) pick = r;
        }
        return pick;
    }
}
