package com.bililite.app;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.List;

/**
 * 备份文件写入系统「下载/BiliLite/」（本机 0.4.104）
 *
 * Android 10（API 29）起公共目录必须走 MediaStore，直接 File 写 Documents/Downloads 会 EACCES；
 * 所以这里用 MediaStore.Downloads 插入 + 写入，并支持列出 / 删除自己写过的备份文件。
 * 旧系统（API < 29）直接写公共 Downloads/BiliLite（需要 WRITE_EXTERNAL_STORAGE，已在 Manifest 里声明 maxSdkVersion=28）。
 */
@CapacitorPlugin(name = "BackupStore")
public class BackupStorePlugin extends Plugin {
  private static final String REL_DIR = "BiliLite";
  private static final String ROOT = Environment.DIRECTORY_DOWNLOADS + "/" + REL_DIR;

  @PluginMethod
  public void savePublic(PluginCall call) {
    final String name = safeName(call.getString("name", ""));
    final String text = call.getString("text", "");
    if (name.isEmpty()) {
      call.reject("文件名不能为空");
      return;
    }
    try {
      String path = writePublic(name, text);
      JSObject res = new JSObject();
      res.put("path", path);
      res.put("name", name);
      call.resolve(res);
    } catch (Exception e) {
      call.reject(e.getMessage() != null ? e.getMessage() : "写入备份失败");
    }
  }

  @PluginMethod
  public void listPublic(PluginCall call) {
    JSArray arr = new JSArray();
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        ContentResolver cr = getContext().getContentResolver();
        String[] proj = {
          MediaStore.Downloads.DISPLAY_NAME,
          MediaStore.Downloads.SIZE,
          MediaStore.Downloads.DATE_MODIFIED,
        };
        String sel = MediaStore.Downloads.RELATIVE_PATH + " LIKE ?";
        try (Cursor c = cr.query(
            MediaStore.Downloads.EXTERNAL_CONTENT_URI,
            proj,
            sel,
            new String[] { ROOT + "%" },
            MediaStore.Downloads.DATE_MODIFIED + " DESC")) {
          if (c != null) {
            while (c.moveToNext()) {
              String n = c.getString(0);
              if (n == null || !n.startsWith("bililite-backup-")) continue;
              JSObject o = new JSObject();
              o.put("name", n);
              o.put("size", c.getLong(1));
              o.put("at", c.getLong(2) * 1000L);
              arr.put(o);
            }
          }
        }
      } else {
        File dir = publicDir();
        List<File> files = new ArrayList<>();
        File[] all = dir != null ? dir.listFiles() : null;
        if (all != null) {
          for (File f : all) {
            if (f.isFile() && f.getName().startsWith("bililite-backup-") && f.getName().endsWith(".json")) files.add(f);
          }
        }
        Collections.sort(files, new Comparator<File>() {
          @Override
          public int compare(File a, File b) {
            return Long.compare(b.lastModified(), a.lastModified());
          }
        });
        for (File f : files) {
          JSObject o = new JSObject();
          o.put("name", f.getName());
          o.put("size", f.length());
          o.put("at", f.lastModified());
          arr.put(o);
        }
      }
      JSObject res = new JSObject();
      res.put("items", arr);
      call.resolve(res);
    } catch (Exception e) {
      call.reject(e.getMessage() != null ? e.getMessage() : "读取备份列表失败");
    }
  }

  @PluginMethod
  public void deletePublic(PluginCall call) {
    final String name = safeName(call.getString("name", ""));
    if (name.isEmpty()) {
      JSObject empty = new JSObject();
      empty.put("ok", false);
      call.resolve(empty);
      return;
    }
    try {
      boolean ok = false;
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        ContentResolver cr = getContext().getContentResolver();
        String sel = MediaStore.Downloads.DISPLAY_NAME + "=? AND " + MediaStore.Downloads.RELATIVE_PATH + " LIKE ?";
        List<Uri> uris = new ArrayList<>();
        try (Cursor c = cr.query(
            MediaStore.Downloads.EXTERNAL_CONTENT_URI,
            new String[] { MediaStore.Downloads._ID },
            sel,
            new String[] { name, ROOT + "%" },
            null)) {
          if (c != null) {
            while (c.moveToNext()) {
              uris.add(Uri.withAppendedPath(MediaStore.Downloads.EXTERNAL_CONTENT_URI, String.valueOf(c.getLong(0))));
            }
          }
        }
        for (Uri u : uris) {
          try {
            if (cr.delete(u, null, null) > 0) ok = true;
          } catch (Exception ignored) {
            // 个别文件可能不是本 App 创建的，删不掉就跳过
          }
        }
      } else {
        File dir = publicDir();
        File f = dir != null ? new File(dir, name) : null;
        if (f != null && f.exists()) ok = f.delete();
      }
      JSObject res = new JSObject();
      res.put("ok", ok);
      call.resolve(res);
    } catch (Exception e) {
      JSObject res = new JSObject();
      res.put("ok", false);
      call.resolve(res);
    }
  }

  private String safeName(String raw) {
    String n = raw == null ? "" : raw.trim();
    n = n.replace("/", "_").replace("\\", "_").replace("\u0000", "");
    if (n.length() > 120) n = n.substring(0, 120);
    return n;
  }

  private File publicDir() {
    File dir = new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS), REL_DIR);
    if (!dir.exists()) dir.mkdirs();
    return dir;
  }

  private String writePublic(String name, String text) throws Exception {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      ContentResolver cr = getContext().getContentResolver();
      deleteExisting(cr, name);
      ContentValues v = new ContentValues();
      v.put(MediaStore.Downloads.DISPLAY_NAME, name);
      v.put(MediaStore.Downloads.MIME_TYPE, "application/json");
      v.put(MediaStore.Downloads.RELATIVE_PATH, ROOT);
      v.put(MediaStore.Downloads.IS_PENDING, 1);
      Uri uri = cr.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
      if (uri == null) throw new Exception("无法创建文件（下载目录不可写）");
      try (OutputStream os = cr.openOutputStream(uri)) {
        if (os == null) throw new Exception("无法写入文件");
        os.write(text.getBytes(StandardCharsets.UTF_8));
        os.flush();
      }
      ContentValues done = new ContentValues();
      done.put(MediaStore.Downloads.IS_PENDING, 0);
      cr.update(uri, done, null, null);
      return "下载/" + REL_DIR + "/" + name;
    }
    File dir = publicDir();
    if (dir == null || !dir.exists()) throw new Exception("无法创建下载目录");
    File file = new File(dir, name);
    try (FileOutputStream fos = new FileOutputStream(file)) {
      fos.write(text.getBytes(StandardCharsets.UTF_8));
    }
    return "下载/" + REL_DIR + "/" + name;
  }

  private void deleteExisting(ContentResolver cr, String name) {
    try {
      cr.delete(
          MediaStore.Downloads.EXTERNAL_CONTENT_URI,
          MediaStore.Downloads.DISPLAY_NAME + "=? AND " + MediaStore.Downloads.RELATIVE_PATH + " LIKE ?",
          new String[] { name, ROOT + "%" });
    } catch (Exception ignored) {
      // 同名的旧文件删不掉时，MediaStore 会自己改名，不影响这次写入
    }
  }
}
