package com.sanye.sanye_anime;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "SanyeFeedback")
public class SanyeFeedbackPlugin extends Plugin {
    @PluginMethod
    public void share(PluginCall call) {
        String text = call.getString("text");
        if (text == null || text.isBlank() || text.length() > 2100) {
            call.reject("反馈文本无效或过长");
            return;
        }
        Intent intent = new Intent(Intent.ACTION_SEND);
        intent.setType("text/plain");
        intent.putExtra(Intent.EXTRA_TEXT, text);
        intent.putExtra(Intent.EXTRA_SUBJECT, "三叶动漫反馈");
        getActivity().runOnUiThread(() -> {
            try {
                getActivity().startActivity(Intent.createChooser(intent, "分享反馈"));
                call.resolve();
            } catch (ActivityNotFoundException | SecurityException failure) {
                call.reject("无法打开系统分享", failure);
            }
        });
    }
}
