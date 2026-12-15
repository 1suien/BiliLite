package com.bililite.app;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.SeekBar;
import android.widget.TextView;
import android.widget.Toast;
import androidx.annotation.Nullable;
import java.util.ArrayList;
import java.util.List;
import androidx.media3.common.MediaItem;
import androidx.media3.common.PlaybackParameters;
import androidx.media3.common.Player;
import androidx.media3.datasource.DefaultHttpDataSource;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.exoplayer.source.MediaSource;
import androidx.media3.exoplayer.source.MergingMediaSource;
import androidx.media3.exoplayer.source.ProgressiveMediaSource;
import androidx.media3.ui.AspectRatioFrameLayout;
import androidx.media3.ui.PlayerView;

/**
 * 原生播放页（本机 0.4.72）：Media3/ExoPlayer 全屏播放 B 站 DASH 视频/音频两路。
 *
 * 为什么加它：WebView + MSE 的起播、跳转、暂停恢复都受浏览器限制；
 * 原生 ExoPlayer 硬解 + Range 请求，三者一次解决（B 站 0.6.25 原生版同思路）。
 *
 * 界面：自绘（返回 / 标题 / 播放暂停 / 进度 / 时间 / 倍速），点「返回」把当前进度回传给网页。
 */
public class PlayerActivity extends Activity {

  public static final String EXTRA_VIDEO = "videoUrl";
  public static final String EXTRA_AUDIO = "audioUrl";
  public static final String EXTRA_TITLE = "title";
  public static final String EXTRA_AT = "at";
  public static final String EXTRA_RATE = "rate";
  public static final String EXTRA_REFERER = "referer";
  public static final String EXTRA_UA = "ua";
  public static final String EXTRA_VIDEO_LIST = "videoUrls";
  public static final String EXTRA_AUDIO_LIST = "audioUrls";
  public static final String EXTRA_ERROR = "error";
  public static final String RESULT_POSITION = "position";

  private static final String DEFAULT_UA =
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

  private ExoPlayer player;
  private PlayerView playerView;
  private SeekBar seekBar;
  private TextView timeText;
  private TextView rateText;
  private TextView playText;
  private TextView bufferText;
  private final Handler ui = new Handler(Looper.getMainLooper());
  private boolean dragging = false;
  private float rate = 1f;
  private String title = "";
  /** 0.4.111：线路列表，主线路失败时自动换备份线路（B 站部分 CDN 会 403） */
  private final List<String> videoUrls = new ArrayList<>();
  private final List<String> audioUrls = new ArrayList<>();
  private int vi = 0;
  private int ai = 0;
  private String lastError = "";
  private DefaultHttpDataSource.Factory httpFactory;

  @Override
  protected void onCreate(@Nullable Bundle savedInstanceState) {
    super.onCreate(savedInstanceState);
    String videoUrl = getIntent().getStringExtra(EXTRA_VIDEO);
    String audioUrl = getIntent().getStringExtra(EXTRA_AUDIO);
    title = getIntent().getStringExtra(EXTRA_TITLE);
    double at = getIntent().getDoubleExtra(EXTRA_AT, 0);
    rate = (float) getIntent().getDoubleExtra(EXTRA_RATE, 1);
    if (rate <= 0) rate = 1f;
    String referer = getIntent().getStringExtra(EXTRA_REFERER);
    String ua = getIntent().getStringExtra(EXTRA_UA);
    if (ua == null || ua.isEmpty()) ua = DEFAULT_UA;
    // 0.4.111：线路列表（主线路 + 备份）——主线路失败自动换下一条
    ArrayList<String> vl = getIntent().getStringArrayListExtra(EXTRA_VIDEO_LIST);
    if (vl != null) for (String s : vl) if (s != null && !s.isEmpty()) videoUrls.add(s);
    if (videoUrls.isEmpty() && videoUrl != null && !videoUrl.isEmpty()) videoUrls.add(videoUrl);
    ArrayList<String> al = getIntent().getStringArrayListExtra(EXTRA_AUDIO_LIST);
    if (al != null) for (String s : al) if (s != null && !s.isEmpty()) audioUrls.add(s);
    if (audioUrls.isEmpty() && audioUrl != null && !audioUrl.isEmpty()) audioUrls.add(audioUrl);
    if (videoUrls.isEmpty()) {
      Toast.makeText(this, "没有播放地址", Toast.LENGTH_SHORT).show();
      finish();
      return;
    }
    buildUi();

    java.util.Map<String, String> headers = new java.util.HashMap<>();
    headers.put("Referer", referer == null || referer.isEmpty() ? "https://www.bilibili.com/" : referer);
    headers.put("User-Agent", ua);
    httpFactory = new DefaultHttpDataSource.Factory()
      .setUserAgent(ua)
      .setDefaultRequestProperties(headers)
      .setAllowCrossProtocolRedirects(true);

    player = new ExoPlayer.Builder(this).build();
    playerView.setPlayer(player);
    player.addListener(
      new Player.Listener() {
        @Override
        public void onPlaybackStateChanged(int state) {
          if (state == Player.STATE_BUFFERING) bufferText.setVisibility(View.VISIBLE);
          else bufferText.setVisibility(View.GONE);
          if (state == Player.STATE_ENDED) {
            player.setPlayWhenReady(false);
          }
          updateUi();
        }

        @Override
        public void onIsPlayingChanged(boolean isPlaying) {
          updateUi();
        }

        @Override
        public void onPlayerError(androidx.media3.common.PlaybackException error) {
          String m = error == null ? "未知错误" : error.getMessage();
          bufferText.setVisibility(View.GONE);
          lastError = m == null ? "未知错误" : m;
          long posMs = 0;
          try {
            posMs = player == null ? 0 : Math.max(0, player.getCurrentPosition());
          } catch (Throwable ignored) {}
          boolean switched = false;
          if (vi + 1 < videoUrls.size()) {
            vi++;
            switched = true;
          } else if (ai + 1 < audioUrls.size()) {
            ai++;
            switched = true;
          }
          if (switched) {
            Toast.makeText(PlayerActivity.this, "这条线路出错，换下一条线路…", Toast.LENGTH_SHORT).show();
            applySource(posMs / 1000.0);
            return;
          }
          Toast.makeText(PlayerActivity.this, "播放出错：" + lastError, Toast.LENGTH_LONG).show();
          ui.postDelayed(PlayerActivity.this::finishWithPosition, 900);
        }
      }
    );
    applySource(at);
    updateRateLabel();
    ui.post(tick);
  }

  /** 0.4.111：按当前线路下标拼媒体源（video 主 + 可选 audio，MergingMediaSource） */
  private MediaSource buildSource() {
    String videoUrl = videoUrls.get(Math.min(vi, videoUrls.size() - 1));
    MediaSource video = new ProgressiveMediaSource.Factory(httpFactory).createMediaSource(MediaItem.fromUri(Uri.parse(videoUrl)));
    if (!audioUrls.isEmpty()) {
      String audioUrl = audioUrls.get(Math.min(ai, audioUrls.size() - 1));
      if (audioUrl != null && !audioUrl.isEmpty()) {
        MediaSource audio = new ProgressiveMediaSource.Factory(httpFactory).createMediaSource(MediaItem.fromUri(Uri.parse(audioUrl)));
        return new MergingMediaSource(video, audio);
      }
    }
    return video;
  }

  /** 装载当前线路并从 at 秒起播 */
  private void applySource(double at) {
    if (player == null) return;
    player.setMediaSource(buildSource(), true);
    player.setPlaybackParameters(new PlaybackParameters(rate));
    player.seekTo((long) (Math.max(0, at) * 1000));
    player.setPlayWhenReady(true);
    player.prepare();
  }

  private void buildUi() {
    FrameLayout root = new FrameLayout(this);
    root.setBackgroundColor(Color.BLACK);

    playerView = new PlayerView(this);
    playerView.setUseController(false); // 用自绘控制条
    playerView.setResizeMode(AspectRatioFrameLayout.RESIZE_MODE_FIT);
    root.addView(playerView, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

    bufferText = new TextView(this);
    bufferText.setText("缓冲中…");
    bufferText.setTextColor(0xFFEEEEEE);
    bufferText.setTextSize(14);
    bufferText.setGravity(Gravity.CENTER);
    bufferText.setVisibility(View.GONE);
    FrameLayout.LayoutParams bp = new FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.CENTER);
    root.addView(bufferText, bp);

    // 顶部：返回 + 标题
    LinearLayout top = new LinearLayout(this);
    top.setOrientation(LinearLayout.HORIZONTAL);
    top.setGravity(Gravity.CENTER_VERTICAL);
    top.setPadding(dp(14), dp(10), dp(14), dp(10));
    GradientDrawable topBg = new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM, new int[] { 0xCC000000, 0x00000000 });
    top.setBackground(topBg);
    TextView back = new TextView(this);
    back.setText("‹");
    back.setTextSize(30);
    back.setTextColor(Color.WHITE);
    back.setPadding(dp(10), 0, dp(10), dp(4));
    back.setOnClickListener(v -> finishWithPosition());
    top.addView(back);
    TextView titleView = new TextView(this);
    titleView.setText(title == null ? "" : title);
    titleView.setTextColor(Color.WHITE);
    titleView.setTextSize(15);
    titleView.setSingleLine(true);
    titleView.setEllipsize(android.text.TextUtils.TruncateAt.END);
    top.addView(titleView, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
    root.addView(top, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.TOP));

    // 底部控制条
    LinearLayout bar = new LinearLayout(this);
    bar.setOrientation(LinearLayout.HORIZONTAL);
    bar.setGravity(Gravity.CENTER_VERTICAL);
    bar.setPadding(dp(14), dp(10), dp(14), dp(14));
    GradientDrawable barBg = new GradientDrawable(GradientDrawable.Orientation.BOTTOM_TOP, new int[] { 0xDD000000, 0x00000000 });
    bar.setBackground(barBg);

    playText = new TextView(this);
    playText.setText("▶");
    playText.setTextSize(22);
    playText.setTextColor(Color.WHITE);
    playText.setPadding(dp(8), 0, dp(14), 0);
    playText.setOnClickListener(v -> togglePlay());
    bar.addView(playText);

    timeText = new TextView(this);
    timeText.setTextColor(Color.WHITE);
    timeText.setTextSize(12);
    timeText.setText("0:00 / 0:00");
    bar.addView(timeText);

    seekBar = new SeekBar(this);
    seekBar.setPadding(dp(10), 0, dp(10), 0);
    LinearLayout.LayoutParams sp = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
    bar.addView(seekBar, sp);
    seekBar.setOnSeekBarChangeListener(
      new SeekBar.OnSeekBarChangeListener() {
        @Override
        public void onProgressChanged(SeekBar sb, int progress, boolean fromUser) {}

        @Override
        public void onStartTrackingTouch(SeekBar sb) {
          dragging = true;
        }

        @Override
        public void onStopTrackingTouch(SeekBar sb) {
          dragging = false;
          if (player != null && player.getDuration() > 0) {
            player.seekTo((long) (player.getDuration() * sb.getProgress() / 1000.0));
          }
        }
      }
    );

    rateText = new TextView(this);
    rateText.setTextColor(Color.WHITE);
    rateText.setTextSize(13);
    rateText.setPadding(dp(10), 0, dp(4), 0);
    rateText.setOnClickListener(v -> cycleRate());
    bar.addView(rateText);

    root.addView(bar, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM));
    setContentView(root);

    // 沉浸式全屏
    try {
      WindowInsetsController c = getWindow().getInsetsController();
      if (c != null) {
        c.hide(WindowInsets.Type.statusBars() | WindowInsets.Type.navigationBars());
        c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
      }
    } catch (Throwable ignored) {}
    getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
  }

  private final Runnable tick =
    new Runnable() {
      @Override
      public void run() {
        if (player != null) {
          long dur = Math.max(0, player.getDuration());
          long pos = Math.max(0, player.getCurrentPosition());
          if (!dragging) {
            if (dur > 0) seekBar.setProgress((int) Math.min(1000, pos * 1000 / dur));
            else seekBar.setProgress(0);
          }
          timeText.setText(fmt(pos) + " / " + (dur > 0 ? fmt(dur) : "—"));
          updateUi();
        }
        ui.postDelayed(this, 500);
      }
    };

  private void updateUi() {
    if (player == null || playText == null) return;
    playText.setText(player.getPlayWhenReady() && player.isPlaying() ? "❚❚" : "▶");
  }

  private void updateRateLabel() {
    rateText.setText(rate + "x");
  }

  private void togglePlay() {
    if (player == null) return;
    if (player.isPlaying()) player.pause();
    else player.play();
    updateUi();
  }

  private void cycleRate() {
    float[] rates = new float[] { 1f, 1.25f, 1.5f, 2f, 0.75f };
    int idx = 0;
    for (int i = 0; i < rates.length; i++) if (Math.abs(rates[i] - rate) < 0.01f) idx = i;
    rate = rates[(idx + 1) % rates.length];
    if (player != null) player.setPlaybackParameters(new PlaybackParameters(rate));
    updateRateLabel();
  }

  private void finishWithPosition() {
    long pos = player == null ? 0 : Math.max(0, player.getCurrentPosition()) / 1000;
    Intent data = new Intent();
    data.putExtra(RESULT_POSITION, pos);
    data.putExtra(EXTRA_ERROR, lastError == null ? "" : lastError);
    setResult(RESULT_OK, data);
    finish();
  }

  @Override
  public void onBackPressed() {
    finishWithPosition();
  }

  @Override
  protected void onPause() {
    super.onPause();
    try {
      if (player != null) player.pause();
    } catch (Throwable ignored) {}
  }

  @Override
  protected void onDestroy() {
    ui.removeCallbacksAndMessages(null);
    if (player != null) {
      try {
        player.release();
      } catch (Throwable ignored) {}
      player = null;
    }
    super.onDestroy();
  }

  private static String fmt(long ms) {
    long s = Math.max(0, ms / 1000);
    long h = s / 3600;
    long m = (s % 3600) / 60;
    long sec = s % 60;
    if (h > 0) return h + ":" + pad(m) + ":" + pad(sec);
    return m + ":" + pad(sec);
  }

  private static String pad(long v) {
    return v < 10 ? "0" + v : String.valueOf(v);
  }

  private int dp(int v) {
    return Math.round(v * getResources().getDisplayMetrics().density);
  }
}
