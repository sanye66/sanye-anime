package com.sanye.sanye_anime;

import static org.junit.Assert.*;

import android.content.Context;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteOpenHelper;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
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
        Class<?> helperClass = Class.forName(SanyeCatalogPlugin.class.getName() + "$CatalogDatabase");
        Constructor<?> constructor = helperClass.getDeclaredConstructor(Context.class);
        constructor.setAccessible(true);
        try (SQLiteOpenHelper helper = (SQLiteOpenHelper) constructor.newInstance(context);
             SQLiteDatabase db = SQLiteDatabase.create(null)) {
            helper.onCreate(db);
            db.execSQL("INSERT INTO saved_media (title,url,updated_at,cover_url) VALUES ('已收藏','https://media.example.org/saved',1,'/assets/cover.jpg')");
            db.execSQL("INSERT INTO watch_history (media_url,title,episode_id,episode_title,line_id,position_seconds,duration_seconds,updated_at) VALUES "
                + "('https://media.example.org/saved','原名称','1','第1集','main',12,60,1),"
                + "('https://media.example.org/alternate','已收藏','2','第2集','main',23,60,2),"
                + "('https://media.example.org/missing','未收藏','3','第3集','main',34,60,3)");

            // 旧版缺图触发封面回填，同一次升级也必须保留历史记录。
            helper.onUpgrade(db, 5, 9);
            try (Cursor rows = db.rawQuery("SELECT cover_url, position_seconds FROM watch_history ORDER BY updated_at", null)) {
                assertEquals(3, rows.getCount());
                assertTrue(rows.moveToNext());
                assertEquals("/assets/cover.jpg", rows.getString(0));
                assertTrue(rows.moveToNext());
                assertEquals("/assets/cover.jpg", rows.getString(0));
                assertTrue(rows.moveToNext());
                assertEquals("", rows.getString(0));
                assertEquals(34, rows.getDouble(1), 0);
            }
        }
    }
}
