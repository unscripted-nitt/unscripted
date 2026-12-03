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
import android.graphics.PointF;

import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.face.Face;
import com.google.mlkit.vision.face.FaceContour;
import com.google.mlkit.vision.face.FaceDetection;
import com.google.mlkit.vision.face.FaceDetector;
import com.google.mlkit.vision.face.FaceDetectorOptions;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/**
 * Which way the player is facing, for the Arena's Living Audience, and (in prize
 * weeks) how open their mouth is, so the game can check that the lips move with
 * the voice (a recording or an AI voice played from another device doesn't).
 *
 * Uses the front camera at a small size and its lowest frame rate, checks about
 * five frames a second (about nine with the mouth check) with ML Kit, on the phone:
 * nothing is saved or sent, and it stops completely when the round ends. No
 * preview is shown and no photos are taken.
 *
 * Threading: camera callbacks run on a background thread; everything that touches
 * the detector, the reader or the listener runs on the main thread, so stopping
 * never frees an image that ML Kit is still reading.
 */
final class ArenaFace {

    interface Listener {
        /** mouth: inner-lip gap as a share of the face's height (0 = closed), or -1 if not measured. */
        void onFace(boolean present, float yaw, float pitch, float smile, float mouth);
        /** "downloading" while Google Play services fetches the face model (keeps trying). */
        void onStatus(String status);
        /** The camera or the face model can't be used; the game carries on voice-only. */
        void onError(String why);
    }

    private static final long CHECK_EVERY_MS = 190;
    private static final long CHECK_MOUTH_EVERY_MS = 110;
    private static final long GIVE_UP_DOWNLOAD_MS = 60_000;

    private final Context context;
    private final Listener listener;
    private final boolean mouth;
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

    ArenaFace(Context context, Listener listener, boolean mouth) {
        this.context = context.getApplicationContext();
        this.listener = listener;
        this.mouth = mouth;
    }

    private static FaceDetector newDetector() {
        return newDetector(false);
    }

    /** contours: also find the lip outlines (one face only; a little slower). */
    private static FaceDetector newDetector(boolean contours) {
        return FaceDetection.getClient(new FaceDetectorOptions.Builder()
                .setPerformanceMode(FaceDetectorOptions.PERFORMANCE_MODE_FAST)
                .setClassificationMode(FaceDetectorOptions.CLASSIFICATION_MODE_ALL)
                .setLandmarkMode(FaceDetectorOptions.LANDMARK_MODE_NONE)
                .setContourMode(contours ? FaceDetectorOptions.CONTOUR_MODE_ALL : FaceDetectorOptions.CONTOUR_MODE_NONE)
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

            detector = newDetector(mouth);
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
        nextAt = now + (mouth ? CHECK_MOUTH_EVERY_MS : CHECK_EVERY_MS);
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
            listener.onFace(false, 0f, 0f, 0f, -1f);
            return;
        }
        Face best = faces.get(0);
        for (Face f : faces) if (f.getBoundingBox().width() > best.getBoundingBox().width()) best = f;
        Float smileP = best.getSmilingProbability();
        listener.onFace(true, best.getHeadEulerAngleY(), best.getHeadEulerAngleX(), smileP == null ? 0f : smileP,
                mouth ? mouthOpen(best) : -1f);
    }

    /**
     * How far apart the inner lips are, as a share of the face's height
     * (about 0 closed, 0.03-0.12 while talking). -1 if the lips weren't found.
     */
    static float mouthOpen(Face face) {
        try {
            FaceContour top = face.getContour(FaceContour.UPPER_LIP_BOTTOM);
            FaceContour bottom = face.getContour(FaceContour.LOWER_LIP_TOP);
            if (top == null || bottom == null) return -1f;
            float a = middleY(top.getPoints());
            float b = middleY(bottom.getPoints());
            float h = face.getBoundingBox().height();
            if (Float.isNaN(a) || Float.isNaN(b) || h <= 0) return -1f;
            float gap = (b - a) / h;
            return Math.max(0f, Math.min(0.5f, gap));
        } catch (Exception e) {
            return -1f;
        }
    }

    /** Average height of the middle third of a lip outline (the centre of the mouth). */
    private static float middleY(List<PointF> pts) {
        if (pts == null || pts.isEmpty()) return Float.NaN;
        List<PointF> s = new ArrayList<>(pts);
        Collections.sort(s, (p, q) -> Float.compare(p.x, q.x));
        int n = s.size();
        int from = n / 3, to = Math.max(from + 1, n - n / 3);
        float sum = 0;
        for (int i = from; i < to; i++) sum += s.get(i).y;
        return sum / (to - from);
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
