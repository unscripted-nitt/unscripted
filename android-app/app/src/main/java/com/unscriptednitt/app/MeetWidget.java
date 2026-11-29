package com.unscriptednitt.app;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.view.View;
import android.widget.RemoteViews;

import org.json.JSONObject;

/** Home-screen widget: next meet, when it starts, your role, rank and streak. */
public class MeetWidget extends AppWidgetProvider {

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        for (int id : ids) manager.updateAppWidget(id, views(context));
        ReminderWorker.schedule(context);
    }

    static void updateAll(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        int[] ids = m.getAppWidgetIds(new ComponentName(c, MeetWidget.class));
        if (ids == null || ids.length == 0) return;
        RemoteViews v = views(c);
        for (int id : ids) m.updateAppWidget(id, v);
    }

    private static RemoteViews views(Context c) {
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.meet_widget);
        JSONObject s = Store.snapshot(c);
        JSONObject meet = s.optJSONObject("nextMeet");
        String defaultTime = s.optString("defaultTime", Store.DEFAULT_MEET_TIME);

        if (!Session.signedIn(c)) {
            v.setTextViewText(R.id.w_title, "Sign in to see your meets");
            v.setTextViewText(R.id.w_when, "");
        } else if (meet == null) {
            v.setTextViewText(R.id.w_title, "No meet scheduled yet");
            v.setTextViewText(R.id.w_when, "The next meet shows up here");
        } else {
            v.setTextViewText(R.id.w_title, meet.optString("title", "Next meet"));
            v.setTextViewText(R.id.w_when, ReminderWorker.whenLabel(meet, defaultTime));
        }
        String roles = Store.rolesText(meet);
        v.setTextViewText(R.id.w_role, roles.isEmpty() ? "No role yet" : "You: " + roles);
        v.setViewVisibility(R.id.w_role, meet == null ? View.GONE : View.VISIBLE);

        int rank = s.optInt("rank", 0);
        v.setTextViewText(R.id.w_rank, rank > 0 ? "#" + rank + " · " + s.optInt("points", 0) + " pts" : "");
        int streak = s.optInt("streak", 0);
        v.setTextViewText(R.id.w_streak, streak > 0 ? "🔥 " + streak : "");

        v.setOnClickPendingIntent(R.id.widget_root, Notifier.openApp(c, "progress", 4242));
        return v;
    }
}
