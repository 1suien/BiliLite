package com.bililite.app;

import android.content.Intent;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * 原生播放器桥（本机 0.4.72）：网页把 B 站 DASH 的视频/音频 URL 交给原生播放页，
 * 退出时把播放进度回传给网页（网页再把进度条挪回去）。
 */
@CapacitorPlugin(name = "NativePlayer")
public class PlayerPlugin extends Plugin {

  /** 打开原生播放页：{videoUrl, audioUrl?, title?, at?, rate?, referer?, ua?} → {position} */
  @PluginMethod
  public void open(PluginCall call) {
    String videoUrl = call.getString("videoUrl");
    if (videoUrl == null || videoUrl.isEmpty()) {
      call.reject("缺少视频地址");
      return;
    }
    Intent intent = new Intent(getContext(), PlayerActivity.class);
    intent.putExtra(PlayerActivity.EXTRA_VIDEO, videoUrl);
    intent.putExtra(PlayerActivity.EXTRA_AUDIO, call.getString("audioUrl", ""));
    // 0.4.111：线路列表（主线路 + 备份）；原生页主线路失败会自动换下一条
    intent.putStringArrayListExtra(PlayerActivity.EXTRA_VIDEO_LIST, stringList(call, "videoUrls", videoUrl));
    intent.putStringArrayListExtra(PlayerActivity.EXTRA_AUDIO_LIST, stringList(call, "audioUrls", call.getString("audioUrl", "")));
    intent.putExtra(PlayerActivity.EXTRA_TITLE, call.getString("title", ""));
    intent.putExtra(PlayerActivity.EXTRA_AT, call.getDouble("at", 0d));
    intent.putExtra(PlayerActivity.EXTRA_RATE, call.getDouble("rate", 1d));
    intent.putExtra(PlayerActivity.EXTRA_REFERER, call.getString("referer", "https://www.bilibili.com/"));
    intent.putExtra(PlayerActivity.EXTRA_UA, call.getString("ua", ""));
    try {
      startActivityForResult(call, intent, "openResult");
    } catch (Exception e) {
      call.reject("打开原生播放页失败：" + e.getMessage());
    }
  }

  @ActivityCallback
  private void openResult(PluginCall call, ActivityResult result) {
    if (call == null) return;
    JSObject res = new JSObject();
    double position = 0;
    String error = "";
    if (result != null && result.getResultCode() == android.app.Activity.RESULT_OK && result.getData() != null) {
      position = result.getData().getLongExtra(PlayerActivity.RESULT_POSITION, 0);
      String err = result.getData().getStringExtra(PlayerActivity.EXTRA_ERROR);
      if (err != null) error = err;
    }
    res.put("position", position);
    res.put("error", error);
    call.resolve(res);
  }

  /** 0.4.111：JS 传进来的地址数组 → ArrayList，空时退回单个地址 */
  private java.util.ArrayList<String> stringList(PluginCall call, String key, String fallback) {
    java.util.ArrayList<String> out = new java.util.ArrayList<>();
    try {
      com.getcapacitor.JSArray arr = call.getArray(key);
      if (arr != null) {
        for (int i = 0; i < arr.length(); i++) {
          String s = arr.getString(i);
          if (s != null && !s.isEmpty()) out.add(s);
        }
      }
    } catch (Throwable ignored) {}
    if (out.isEmpty() && fallback != null && !fallback.isEmpty()) out.add(fallback);
    return out;
  }
}
