package com.davaajandasi.app;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.provider.DocumentsContract;
import androidx.activity.result.ActivityResult;
import android.util.Base64;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.BufferedReader;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.regex.Pattern;

@CapacitorPlugin(name = "DocumentFolder")
public class DocumentFolderPlugin extends Plugin {

    private static Pattern globToPattern(String glob) {
        String raw = (glob == null || glob.trim().isEmpty()) ? "*" : glob.trim();
        StringBuilder sb = new StringBuilder("^");
        for (int i = 0; i < raw.length(); i++) {
            char c = raw.charAt(i);
            if (c == '*') {
                sb.append(".*");
            } else if (c == '?') {
                sb.append('.');
            } else if ("\\[]{}()^$.+|".indexOf(c) >= 0) {
                sb.append('\\').append(c);
            } else {
                sb.append(c);
            }
        }
        sb.append('$');
        return Pattern.compile(sb.toString(), Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);
    }

    private String queryFolderName(ContentResolver resolver, Uri treeUri) {
        String docId = DocumentsContract.getTreeDocumentId(treeUri);
        Uri docUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, docId);
        String[] proj = new String[] { DocumentsContract.Document.COLUMN_DISPLAY_NAME };
        try (Cursor c = resolver.query(docUri, proj, null, null, null)) {
            if (c != null && c.moveToFirst()) {
                String name = c.getString(0);
                if (name != null && !name.trim().isEmpty()) {
                    return name.trim();
                }
            }
        } catch (Exception ignored) {
        }
        return docId != null ? docId : "Seçili klasör";
    }

    private static String readUtf8(ContentResolver resolver, Uri docUri) throws IOException {
        try (InputStream is = resolver.openInputStream(docUri)) {
            if (is == null) {
                throw new IOException("Belge akışı açılamadı.");
            }
            BufferedReader reader = new BufferedReader(new InputStreamReader(is, StandardCharsets.UTF_8));
            StringBuilder sb = new StringBuilder();
            char[] buf = new char[4096];
            int n;
            while ((n = reader.read(buf)) >= 0) {
                sb.append(buf, 0, n);
            }
            return sb.toString();
        }
    }

    private static final class DocMatch {
        final String docId;
        final String name;
        final long lastModified;

        DocMatch(String docId, String name, long lastModified) {
            this.docId = docId;
            this.name = name;
            this.lastModified = lastModified;
        }
    }

    private DocMatch findNewestChild(ContentResolver resolver, Uri treeUri, Pattern nameRx) {
        String treeDocId = DocumentsContract.getTreeDocumentId(treeUri);
        Uri childrenUri = DocumentsContract.buildChildDocumentsUriUsingTree(treeUri, treeDocId);
        String[] proj = new String[] {
            DocumentsContract.Document.COLUMN_DOCUMENT_ID,
            DocumentsContract.Document.COLUMN_DISPLAY_NAME,
            DocumentsContract.Document.COLUMN_MIME_TYPE,
            DocumentsContract.Document.COLUMN_LAST_MODIFIED
        };

        DocMatch best = null;
        try (Cursor c = resolver.query(childrenUri, proj, null, null, null)) {
            if (c == null) {
                throw new IllegalStateException("Klasör içeriği okunamadı.");
            }
            int idxId = c.getColumnIndexOrThrow(DocumentsContract.Document.COLUMN_DOCUMENT_ID);
            int idxName = c.getColumnIndexOrThrow(DocumentsContract.Document.COLUMN_DISPLAY_NAME);
            int idxMime = c.getColumnIndex(DocumentsContract.Document.COLUMN_MIME_TYPE);
            int idxMod = c.getColumnIndex(DocumentsContract.Document.COLUMN_LAST_MODIFIED);

            while (c.moveToNext()) {
                String mime = idxMime >= 0 ? c.getString(idxMime) : null;
                if (DocumentsContract.Document.MIME_TYPE_DIR.equals(mime)) {
                    continue;
                }
                String name = c.getString(idxName);
                if (name == null || !nameRx.matcher(name.trim()).matches()) {
                    continue;
                }
                String docId = c.getString(idxId);
                long mod = (idxMod >= 0 && !c.isNull(idxMod)) ? c.getLong(idxMod) : 0L;
                if (best == null || mod >= best.lastModified) {
                    best = new DocMatch(docId, name.trim(), mod);
                }
            }
        }
        return best;
    }

    @PluginMethod
    public void pickFolder(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
        intent.addFlags(
            Intent.FLAG_GRANT_READ_URI_PERMISSION
                | Intent.FLAG_GRANT_WRITE_URI_PERMISSION
                | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION
                | Intent.FLAG_GRANT_PREFIX_URI_PERMISSION
        );
        intent.putExtra("android.content.extra.SHOW_ADVANCED", true);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Uri initialUri = Uri.parse(
                "content://com.android.externalstorage.documents/document/" + Uri.encode("primary:Ajanda verisi")
            );
            intent.putExtra(DocumentsContract.EXTRA_INITIAL_URI, initialUri);
        }
        startActivityForResult(call, intent, "handlePickFolderResult");
    }

    @ActivityCallback
    private void handlePickFolderResult(PluginCall call, ActivityResult result) {
        if (call == null) {
            return;
        }
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) {
            call.reject("Klasör seçimi iptal edildi.");
            return;
        }
        Intent data = result.getData();
        Uri treeUri = data.getData();
        ContentResolver resolver = getContext().getContentResolver();
        int takeFlags = data.getFlags() & (Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
        if (takeFlags == 0) {
            takeFlags = Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION;
        }
        try {
            resolver.takePersistableUriPermission(treeUri, takeFlags);
        } catch (SecurityException ex) {
            call.reject("Klasör izni kalıcı olarak alınamadı: " + ex.getMessage(), ex);
            return;
        }
        String name = queryFolderName(resolver, treeUri);
        JSObject ret = new JSObject();
        ret.put("uri", treeUri.toString());
        ret.put("name", name);
        call.resolve(ret);
    }

    @PluginMethod
    public void checkFolder(PluginCall call) {
        String uriStr = call.getString("uri", "");
        if (uriStr == null || uriStr.trim().isEmpty()) {
            call.reject("Klasör URI bilgisi eksik.");
            return;
        }
        try {
            Uri treeUri = Uri.parse(uriStr.trim());
            ContentResolver resolver = getContext().getContentResolver();
            String treeDocId = DocumentsContract.getTreeDocumentId(treeUri);
            Uri childrenUri = DocumentsContract.buildChildDocumentsUriUsingTree(treeUri, treeDocId);
            String[] proj = new String[] { DocumentsContract.Document.COLUMN_DOCUMENT_ID };
            try (Cursor c = resolver.query(childrenUri, proj, null, null, null)) {
                if (c == null) {
                    call.reject("Klasöre erişilemedi.");
                    return;
                }
            }
            JSObject ret = new JSObject();
            ret.put("ok", true);
            ret.put("name", queryFolderName(resolver, treeUri));
            call.resolve(ret);
        } catch (Exception ex) {
            call.reject("Klasöre erişilemedi: " + ex.getMessage(), ex);
        }
    }

    @PluginMethod
    public void readNewestMatchingFile(PluginCall call) {
        String uriStr = call.getString("uri", "");
        String pattern = call.getString("pattern", "*");
        if (uriStr == null || uriStr.trim().isEmpty()) {
            call.reject("Klasör URI bilgisi eksik.");
            return;
        }
        try {
            Uri treeUri = Uri.parse(uriStr.trim());
            ContentResolver resolver = getContext().getContentResolver();
            DocMatch match = findNewestChild(resolver, treeUri, globToPattern(pattern));
            if (match == null) {
                JSObject ret = new JSObject();
                ret.put("found", false);
                call.resolve(ret);
                return;
            }
            Uri docUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, match.docId);
            String content = readUtf8(resolver, docUri);
            JSObject ret = new JSObject();
            ret.put("found", true);
            ret.put("name", match.name);
            ret.put("documentId", match.docId);
            ret.put("lastModified", match.lastModified);
            ret.put("content", content);
            call.resolve(ret);
        } catch (Exception ex) {
            call.reject("Dosya okunamadı: " + ex.getMessage(), ex);
        }
    }

    @PluginMethod
    public void readFile(PluginCall call) {
        String uriStr = call.getString("uri", "");
        String fileName = call.getString("fileName", "");
        if (uriStr == null || uriStr.trim().isEmpty() || fileName == null || fileName.trim().isEmpty()) {
            call.reject("Klasör URI veya dosya adı eksik.");
            return;
        }
        try {
            Uri treeUri = Uri.parse(uriStr.trim());
            ContentResolver resolver = getContext().getContentResolver();
            String exactRegex = Pattern.quote(fileName.trim());
            Pattern rx = Pattern.compile("^" + exactRegex + "$", Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);
            DocMatch match = findNewestChild(resolver, treeUri, rx);
            if (match == null) {
                JSObject ret = new JSObject();
                ret.put("found", false);
                call.resolve(ret);
                return;
            }
            Uri docUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, match.docId);
            String content = readUtf8(resolver, docUri);
            JSObject ret = new JSObject();
            ret.put("found", true);
            ret.put("name", match.name);
            ret.put("documentId", match.docId);
            ret.put("lastModified", match.lastModified);
            ret.put("content", content);
            call.resolve(ret);
        } catch (Exception ex) {
            call.reject("Dosya okunamadı: " + ex.getMessage(), ex);
        }
    }

    @PluginMethod
    public void folderInfo(PluginCall call) {
        String uriStr = call.getString("uri", "");
        if (uriStr == null || uriStr.trim().isEmpty()) {
            call.reject("Klasör URI bilgisi eksik.");
            return;
        }
        try {
            Uri treeUri = Uri.parse(uriStr.trim());
            ContentResolver resolver = getContext().getContentResolver();
            String treeDocId = DocumentsContract.getTreeDocumentId(treeUri);
            Uri docUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, treeDocId);
            String[] proj = new String[] {
                DocumentsContract.Document.COLUMN_DISPLAY_NAME,
                DocumentsContract.Document.COLUMN_LAST_MODIFIED
            };
            long folderModified = 0L;
            String name = null;
            try (Cursor c = resolver.query(docUri, proj, null, null, null)) {
                if (c != null && c.moveToFirst()) {
                    int idxName = c.getColumnIndex(DocumentsContract.Document.COLUMN_DISPLAY_NAME);
                    int idxMod = c.getColumnIndex(DocumentsContract.Document.COLUMN_LAST_MODIFIED);
                    if (idxName >= 0 && !c.isNull(idxName)) {
                        name = c.getString(idxName);
                    }
                    if (idxMod >= 0 && !c.isNull(idxMod)) {
                        folderModified = c.getLong(idxMod);
                    }
                }
            }
            // "Bilgisayardan son veri" yalnızca taraf dosyası veya otomatik süre dosyasıdır;
            // dava-ajandasi-yedek.json gibi uygulama çıktıları bu zamanı değiştirmez.
            DocMatch newest = findNewestChild(resolver, treeUri, globToPattern("dava-taraflari*.csv"));
            DocMatch auto = findNewestChild(resolver, treeUri, globToPattern("otomatik-sureler*.json"));
            if (auto != null && (newest == null || auto.lastModified >= newest.lastModified)) {
                newest = auto;
            }
            long newestModified = newest != null ? newest.lastModified : 0L;
            JSObject ret = new JSObject();
            ret.put("ok", true);
            ret.put("name", name != null && !name.trim().isEmpty() ? name.trim() : queryFolderName(resolver, treeUri));
            ret.put("folderLastModified", folderModified);
            ret.put("newestFileLastModified", newestModified);
            ret.put("lastModified", Math.max(folderModified, newestModified));
            call.resolve(ret);
        } catch (Exception ex) {
            call.reject("Klasör bilgisi okunamadı: " + ex.getMessage(), ex);
        }
    }

    @PluginMethod
    public void writeFile(PluginCall call) {
        String uriStr = call.getString("uri", "");
        String fileName = call.getString("fileName", "");
        String content = call.getString("content", "");
        String mimeType = call.getString("mimeType", "application/json");
        if (uriStr == null || uriStr.trim().isEmpty() || fileName == null || fileName.trim().isEmpty()) {
            call.reject("Klasör URI veya dosya adı eksik.");
            return;
        }
        if (mimeType == null || mimeType.trim().isEmpty()) {
            mimeType = "application/json";
        }
        String cleanName = fileName.trim();
        try {
            Uri treeUri = Uri.parse(uriStr.trim());
            ContentResolver resolver = getContext().getContentResolver();
            Pattern rx = Pattern.compile("^" + Pattern.quote(cleanName) + "$", Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);
            DocMatch existing = findNewestChild(resolver, treeUri, rx);
            boolean created = false;
            Uri docUri;
            if (existing != null) {
                docUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, existing.docId);
            } else {
                String treeDocId = DocumentsContract.getTreeDocumentId(treeUri);
                Uri parentDocUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, treeDocId);
                docUri = DocumentsContract.createDocument(resolver, parentDocUri, mimeType, cleanName);
                if (docUri == null) {
                    call.reject("Dosya oluşturulamadı: " + cleanName);
                    return;
                }
                created = true;
            }

            byte[] bytes = (content != null ? content : "").getBytes(StandardCharsets.UTF_8);
            OutputStream os;
            try {
                os = resolver.openOutputStream(docUri, "wt");
            } catch (IllegalArgumentException | UnsupportedOperationException fallbackEx) {
                os = resolver.openOutputStream(docUri, "rwt");
            }
            if (os == null) {
                call.reject("Dosyaya yazma akışı açılamadı.");
                return;
            }
            try (OutputStream out = os) {
                out.write(bytes);
                out.flush();
            }

            JSObject ret = new JSObject();
            ret.put("ok", true);
            ret.put("name", cleanName);
            ret.put("created", created);
            ret.put("uri", docUri.toString());
            call.resolve(ret);
        } catch (Exception ex) {
            call.reject("Dosyaya yazılamadı: " + ex.getMessage(), ex);
        }
    }

    private static byte[] readBytes(ContentResolver resolver, Uri docUri) throws IOException {
        try (InputStream is = resolver.openInputStream(docUri)) {
            if (is == null) {
                throw new IOException("Belge akışı açılamadı.");
            }
            ByteArrayOutputStream bos = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            int n;
            while ((n = is.read(buf)) >= 0) {
                bos.write(buf, 0, n);
            }
            return bos.toByteArray();
        }
    }

    @PluginMethod
    public void listFiles(PluginCall call) {
        String uriStr = call.getString("uri", "");
        String pattern = call.getString("pattern", "*");
        if (uriStr == null || uriStr.trim().isEmpty()) {
            call.reject("Klasör URI bilgisi eksik.");
            return;
        }
        try {
            Uri treeUri = Uri.parse(uriStr.trim());
            ContentResolver resolver = getContext().getContentResolver();
            String treeDocId = DocumentsContract.getTreeDocumentId(treeUri);
            Uri childrenUri = DocumentsContract.buildChildDocumentsUriUsingTree(treeUri, treeDocId);
            Pattern nameRx = globToPattern(pattern);
            String[] proj = new String[] {
                DocumentsContract.Document.COLUMN_DOCUMENT_ID,
                DocumentsContract.Document.COLUMN_DISPLAY_NAME,
                DocumentsContract.Document.COLUMN_MIME_TYPE,
                DocumentsContract.Document.COLUMN_LAST_MODIFIED,
                DocumentsContract.Document.COLUMN_SIZE
            };
            JSArray files = new JSArray();
            try (Cursor c = resolver.query(childrenUri, proj, null, null, null)) {
                if (c == null) {
                    call.reject("Klasör içeriği okunamadı.");
                    return;
                }
                int idxId = c.getColumnIndexOrThrow(DocumentsContract.Document.COLUMN_DOCUMENT_ID);
                int idxName = c.getColumnIndexOrThrow(DocumentsContract.Document.COLUMN_DISPLAY_NAME);
                int idxMime = c.getColumnIndex(DocumentsContract.Document.COLUMN_MIME_TYPE);
                int idxMod = c.getColumnIndex(DocumentsContract.Document.COLUMN_LAST_MODIFIED);
                int idxSize = c.getColumnIndex(DocumentsContract.Document.COLUMN_SIZE);
                while (c.moveToNext()) {
                    String mime = idxMime >= 0 ? c.getString(idxMime) : null;
                    if (DocumentsContract.Document.MIME_TYPE_DIR.equals(mime)) {
                        continue;
                    }
                    String name = c.getString(idxName);
                    if (name == null || !nameRx.matcher(name.trim()).matches()) {
                        continue;
                    }
                    JSObject item = new JSObject();
                    item.put("documentId", c.getString(idxId));
                    item.put("name", name.trim());
                    item.put("mimeType", mime == null ? "" : mime);
                    item.put("lastModified", (idxMod >= 0 && !c.isNull(idxMod)) ? c.getLong(idxMod) : 0L);
                    item.put("size", (idxSize >= 0 && !c.isNull(idxSize)) ? c.getLong(idxSize) : 0L);
                    files.put(item);
                }
            }
            JSObject ret = new JSObject();
            ret.put("ok", true);
            ret.put("files", files);
            call.resolve(ret);
        } catch (Exception ex) {
            call.reject("Dosyalar listelenemedi: " + ex.getMessage(), ex);
        }
    }

    @PluginMethod
    public void deleteFile(PluginCall call) {
        String uriStr = call.getString("uri", "");
        String fileName = call.getString("fileName", "");
        if (uriStr == null || uriStr.trim().isEmpty() || fileName == null || fileName.trim().isEmpty()) {
            call.reject("Klasör URI veya dosya adı eksik.");
            return;
        }
        try {
            Uri treeUri = Uri.parse(uriStr.trim());
            ContentResolver resolver = getContext().getContentResolver();
            Pattern rx = Pattern.compile("^" + Pattern.quote(fileName.trim()) + "$", Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);
            DocMatch match = findNewestChild(resolver, treeUri, rx);
            if (match == null) {
                JSObject ret = new JSObject();
                ret.put("ok", true);
                ret.put("deleted", false);
                call.resolve(ret);
                return;
            }
            Uri docUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, match.docId);
            boolean deleted = DocumentsContract.deleteDocument(resolver, docUri);
            JSObject ret = new JSObject();
            ret.put("ok", deleted);
            ret.put("deleted", deleted);
            ret.put("name", match.name);
            call.resolve(ret);
        } catch (Exception ex) {
            call.reject("Dosya silinemedi: " + ex.getMessage(), ex);
        }
    }

    @PluginMethod
    public void readBinaryFile(PluginCall call) {
        String uriStr = call.getString("uri", "");
        String fileName = call.getString("fileName", "");
        if (uriStr == null || uriStr.trim().isEmpty() || fileName == null || fileName.trim().isEmpty()) {
            call.reject("Klasör URI veya dosya adı eksik.");
            return;
        }
        try {
            Uri treeUri = Uri.parse(uriStr.trim());
            ContentResolver resolver = getContext().getContentResolver();
            Pattern rx = Pattern.compile("^" + Pattern.quote(fileName.trim()) + "$", Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);
            DocMatch match = findNewestChild(resolver, treeUri, rx);
            if (match == null) {
                JSObject ret = new JSObject();
                ret.put("found", false);
                call.resolve(ret);
                return;
            }
            Uri docUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, match.docId);
            byte[] data = readBytes(resolver, docUri);
            JSObject ret = new JSObject();
            ret.put("found", true);
            ret.put("name", match.name);
            ret.put("documentId", match.docId);
            ret.put("lastModified", match.lastModified);
            ret.put("base64", Base64.encodeToString(data, Base64.NO_WRAP));
            call.resolve(ret);
        } catch (Exception ex) {
            call.reject("İkili dosya okunamadı: " + ex.getMessage(), ex);
        }
    }

    @PluginMethod
    public void writeBinaryFile(PluginCall call) {
        String uriStr = call.getString("uri", "");
        String fileName = call.getString("fileName", "");
        String base64 = call.getString("base64", "");
        String mimeType = call.getString("mimeType", "application/octet-stream");
        if (uriStr == null || uriStr.trim().isEmpty() || fileName == null || fileName.trim().isEmpty()) {
            call.reject("Klasör URI veya dosya adı eksik.");
            return;
        }
        if (mimeType == null || mimeType.trim().isEmpty()) {
            mimeType = "application/octet-stream";
        }
        String cleanName = fileName.trim();
        try {
            byte[] bytes = Base64.decode(base64 == null ? "" : base64, Base64.DEFAULT);
            Uri treeUri = Uri.parse(uriStr.trim());
            ContentResolver resolver = getContext().getContentResolver();
            Pattern rx = Pattern.compile("^" + Pattern.quote(cleanName) + "$", Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);
            DocMatch existing = findNewestChild(resolver, treeUri, rx);
            boolean created = false;
            Uri docUri;
            if (existing != null) {
                docUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, existing.docId);
            } else {
                String treeDocId = DocumentsContract.getTreeDocumentId(treeUri);
                Uri parentDocUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, treeDocId);
                docUri = DocumentsContract.createDocument(resolver, parentDocUri, mimeType, cleanName);
                if (docUri == null) {
                    call.reject("İkili dosya oluşturulamadı: " + cleanName);
                    return;
                }
                created = true;
            }
            OutputStream os;
            try {
                os = resolver.openOutputStream(docUri, "wt");
            } catch (IllegalArgumentException | UnsupportedOperationException fallbackEx) {
                os = resolver.openOutputStream(docUri, "rwt");
            }
            if (os == null) {
                call.reject("İkili dosyaya yazma akışı açılamadı.");
                return;
            }
            try (OutputStream out = os) {
                out.write(bytes);
                out.flush();
            }
            JSObject ret = new JSObject();
            ret.put("ok", true);
            ret.put("name", cleanName);
            ret.put("created", created);
            ret.put("size", bytes.length);
            ret.put("uri", docUri.toString());
            call.resolve(ret);
        } catch (Exception ex) {
            call.reject("İkili dosyaya yazılamadı: " + ex.getMessage(), ex);
        }
    }
}
