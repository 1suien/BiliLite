package com.bililite.app;

import android.content.Intent;
import android.os.Build;
import android.os.Bundle;
import android.webkit.WebSettings;
import android.webkit.WebView;

import com.getcapacitor.BridgeActivity;

/**
 * 安卓端 Activity。
 *
 * 相比 Capacitor 默认实现加了三件事：
 * 1. 注册自己写的四个插件：{@link PipPlugin}（画中画）、{@link ImmersivePlugin}（沉浸式全屏）、
 *    {@link ReminderChannelPlugin}（提醒通知通道 + 测试通知 + 通知设置，本机定制 0.4.14）、
 *    {@link LocalMediaPlugin}（本地媒体导入 / 分享接收，本机定制 0.4.15）；
 * 2. 覆写 onUserLeaveHint()：用户按 Home / 切走时，如果视频正在播就缩成小窗继续播。
 *    这是 Android 的惯例做法，不需要页面里再放个「小窗」按钮。
 * 3. 把 WebView 的 User-Agent 换成桌面 Chrome 的。
 *
 * ★ 第 3 点是必须的：B 站的分片 CDN（`upos-*.bilivideo.com`）会 403 掉移动端 / WebView
 * 的 UA（实测同一分片 + 同一 Referer：桌面 Chrome UA → 206，Chrome 安卓 UA → 403）。
 * 渲染层的播放器是用 fetch 自己拉 DASH 分片喂 MSE 的，这些请求由 WebView 发出，
 * 头就是这里设置的 UA；而接口调用走 CapacitorHttp（{@code src/main/bili/http.js} 的
 * BASE_HEADERS 本来就带桌面 UA），所以只改 WebView 这一处就够。
 */
public class MainActivity extends BridgeActivity {

  /** 别的 App「分享 / 用其他应用打开」传进来的 intent：等渲染层来取（取一次就清空） */
  private static volatile Intent pendingSharedIntent = null;

  /** 与 `src/main/bili/http.js` 里的 UA 保持一致，curl 实测这个串能拿到 206。 */
  private static final String DESKTOP_UA =
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

  @Override
  public void onCreate(Bundle savedInstanceState) {
    // 本机定制 0.4.98：优先 IPv4。
    // 扫码登录用的 passport.bilibili.com 在部分网络下会先解析到不通的 IPv6 地址，
    // HttpURLConnection 会一直等到 connectTimeout（以前 15s，正好被渲染层的 15s 总超时掐掉，
    // 界面显示「请求已取消」）。这里声明优先 IPv4，配合渲染层 8s 的 connectTimeout 快速 fallback。
    try {
      System.setProperty("java.net.preferIPv4Stack", "true");
    } catch (Throwable ignored) {
    }
    // registerPlugin 必须在 super.onCreate() 之前调用，否则插件不会挂到 Bridge 上
    registerPlugin(PipPlugin.class);
    registerPlugin(ImmersivePlugin.class);
    registerPlugin(ReminderChannelPlugin.class);
    registerPlugin(LocalMediaPlugin.class);
    registerPlugin(UpdatePlugin.class);
    registerPlugin(PlayerPlugin.class);
    registerPlugin(SpeechPlugin.class);
    registerPlugin(BackupStorePlugin.class);
    super.onCreate(savedInstanceState);
    applyDesktopUserAgent();
    captureSharedIntent(getIntent());
  }

  /**
   * singleTask 模式下 App 已经开着时收到分享，会走这里（onCreate 不会再跑）。
   * 存下 intent，再通知渲染层来取（页面里监听 window 的 `localShare` 事件）。
   */
  @Override
  protected void onNewIntent(Intent intent) {
    super.onNewIntent(intent);
    setIntent(intent);
    if (captureSharedIntent(intent)) notifyShared();
  }

  /** 通知渲染层来取分享过来的文件（窗口里的 `localShare` 事件） */
  private void notifyShared() {
    try {
      if (getBridge() != null && getBridge().getWebView() != null) {
        getBridge().getWebView().post(() -> getBridge().triggerWindowJSEvent("localShare"));
      }
    } catch (Throwable ignored) {
      // 通知失败也没关系：onResume 里还会再通知一次
    }
  }

  /** 0.4.118：悬浮窗/分屏里 App 一直「可见」，visibilitychange 不会触发；恢复时再提醒一次渲染层去取 */
  static boolean hasPendingShared() {
    return pendingSharedIntent != null;
  }

  /** 取出并清空待处理的分享 intent（LocalMediaPlugin.sharedPending 调用） */
  static Intent takeSharedIntent() {
    Intent intent = pendingSharedIntent;
    pendingSharedIntent = null;
    return intent;
  }

  /**
   * 判断是不是「分享/打开文件」的 intent，是就存起来。
   * 0.4.118：不再只认 SEND/SEND_MULTIPLE/VIEW —— WPS 网盘「用其他应用打开」在部分版本里给的是
   * 自定义 action 或带 ClipData 的 intent；只要带着文件地址（data / clipData / EXTRA_STREAM）且不是
   * 正常的启动 MAIN intent，就当作分享收下。
   */
  private boolean captureSharedIntent(Intent intent) {
    if (intent == null) return false;
    String action = intent.getAction();
    boolean hasData = intent.getData() != null
        || intent.getClipData() != null
        || intent.hasExtra(Intent.EXTRA_STREAM);
    if (!hasData) return false;
    if (Intent.ACTION_MAIN.equals(action)) return false;
    pendingSharedIntent = intent;
    return true;
  }

  @Override
  public void onResume() {
    super.onResume();
    // 兜底：万一 onCreate 时 WebView 还没建好（换 Activity 重建、进程恢复等）
    applyDesktopUserAgent();
    // 0.4.118：还有没被取走的分享 intent 就再通知一次（悬浮窗一直 visible、事件可能丢）
    if (pendingSharedIntent != null) notifyShared();
  }

  /** 让 WebView 发出的所有请求（含渲染层直接 fetch 的 DASH 分片）都带桌面 Chrome UA。 */
  private void applyDesktopUserAgent() {
    try {
      WebView webView = getBridge().getWebView();
      if (webView == null) return;
      WebSettings settings = webView.getSettings();
      if (settings == null) return;
      settings.setUserAgentString(DESKTOP_UA);
    } catch (Throwable ignored) {
      // 拿不到就算了：接口层（CapacitorHttp）自己带 UA，不至于整页不可用
    }
  }

  @Override
  public void onUserLeaveHint() {
    super.onUserLeaveHint();
    PipPlugin pip = PipPlugin.get();
    if (pip == null) return;
    if (!pip.isPlaying()) return;
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
    pip.enterPip();
  }
}
