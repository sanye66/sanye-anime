package com.sanye.sanye_anime;

import static org.junit.Assert.*;
import org.junit.Test;

public class Media3Anime4KPolicyTest {
    @Test public void softwareRenderersUseTheLitePath() {
        assertFalse(Media3Anime4KPolicy.supportsNetwork(null));
        assertFalse(Media3Anime4KPolicy.supportsNetwork("Google SwiftShader"));
        assertFalse(Media3Anime4KPolicy.supportsNetwork(
                "Android Emulator OpenGL ES Translator (Google SwiftShader)"));
        assertFalse(Media3Anime4KPolicy.supportsNetwork("llvmpipe"));
        assertFalse(Media3Anime4KPolicy.supportsNetwork("Mesa offscreen"));
    }

    @Test public void hardwareRenderersEnableTheFourPassNetwork() {
        assertTrue(Media3Anime4KPolicy.supportsNetwork("Adreno (TM) 740"));
        assertTrue(Media3Anime4KPolicy.supportsNetwork("Mali-G715"));
        assertTrue(Media3Anime4KPolicy.supportsNetwork("PowerVR D-Series"));
        assertTrue(Media3Anime4KPolicy.supportsNetwork(
                "Android Emulator OpenGL ES Translator (Intel(R) UHD Graphics 770)"));
    }
}
