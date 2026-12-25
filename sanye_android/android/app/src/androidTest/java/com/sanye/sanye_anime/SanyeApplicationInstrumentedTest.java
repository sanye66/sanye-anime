package com.sanye.sanye_anime;

import static org.junit.Assert.*;

import android.content.Context;
import android.content.ContextWrapper;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteOpenHelper;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import java.io.File;
import java.lang.reflect.Constructor;
import org.junit.Test;
import org.junit.runner.RunWith;

@RunWith(AndroidJUnit4.class)
public class SanyeApplicationInstrumentedTest {

    @Test
    public void usesProjectApplicationId() {
        Context appContext = InstrumentationRegistry.getInstrumentation().getTargetContext();

        assertEquals("com.sanye.sanye_anime", appContext.getPackageName());
    }

    @Test
    public void upgradesHistoryWithAndWithoutMatchingCovers() throws Exception {
        Context context = InstrumentationRegistry.getInstrumentation().getTargetContext();
        File databaseFile = File.createTempFile("catalog-upgrade-", ".db", context.getCacheDir());
        Context testContext = new ContextWrapper(context) {
            @Override public File getDatabasePath(String name) { return databaseFile; }
        };
        Class<?> helperClass = Class.forName(SanyeCatalogPlugin.class.getName() + "$CatalogDatabase");
        Constructor<?> constructor = helperClass.getDeclaredConstructor(Context.class);
        constructor.setAccessible(true);
        try {
            try (SQLiteDatabase db = SQLiteDatabase.openOrCreateDatabase(databaseFile, null)) {
                db.execSQL("CREATE TABLE saved_media (id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, url TEXT NOT NULL UNIQUE, favorite INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL, cover_url TEXT NOT NULL DEFAULT '', summary TEXT NOT NULL DEFAULT '')");
                db.execSQL("CREATE TABLE watch_history (media_url TEXT NOT NULL, title TEXT NOT NULL, episode_id TEXT NOT NULL, episode_title TEXT NOT NULL, line_id TEXT NOT NULL, position_seconds REAL NOT NULL, duration_seconds REAL NOT NULL, completed INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL, cover_url TEXT NOT NULL DEFAULT '', PRIMARY KEY (media_url, episode_id, line_id))");
                db.execSQL("CREATE TABLE app_settings (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL)");
                db.execSQL("INSERT INTO saved_media (title,url,updated_at,cover_url) VALUES ('已收藏','https://media.example.org/saved',1,'/assets/cover.jpg')");
                db.execSQL("INSERT INTO watch_history (media_url,title,episode_id,episode_title,line_id,position_seconds,duration_seconds,updated_at) VALUES "
                    + "('https://media.example.org/saved','原名称','1','第1集','main',12,60,1),"
                    + "('https://media.example.org/alternate','已收藏','2','第2集','main',23,60,2),"
                    + "('https://media.example.org/missing','未收藏','3','第3集','main',34,60,3)");
                db.setVersion(5);
            }

            // 通过真实文件连接执行配置和迁移，关闭后再读回历史。
            try (SQLiteOpenHelper helper = (SQLiteOpenHelper) constructor.newInstance(testContext)) {
                SQLiteDatabase db = helper.getWritableDatabase();
                assertEquals(9, db.getVersion());
                assertTrue(db.isWriteAheadLoggingEnabled());
            }
            try (SQLiteOpenHelper helper = (SQLiteOpenHelper) constructor.newInstance(testContext);
                 Cursor rows = helper.getReadableDatabase().rawQuery("SELECT cover_url, position_seconds, source_key FROM watch_history ORDER BY updated_at", null)) {
                assertEquals(3, rows.getCount());
                assertTrue(rows.moveToNext());
                assertEquals("/assets/cover.jpg", rows.getString(0));
                assertTrue(rows.moveToNext());
                assertEquals("/assets/cover.jpg", rows.getString(0));
                assertTrue(rows.moveToNext());
                assertEquals("", rows.getString(0));
                assertEquals(34, rows.getDouble(1), 0);
                assertEquals("", rows.getString(2));
            }
        } finally {
            SQLiteDatabase.deleteDatabase(databaseFile);
        }
    }
}
