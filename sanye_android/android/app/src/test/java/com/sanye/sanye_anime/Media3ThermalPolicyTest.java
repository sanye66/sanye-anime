package com.sanye.sanye_anime;

import static org.junit.Assert.*;
import org.junit.Test;

public class Media3ThermalPolicyTest {
    @Test public void normalAndLightThermalStatesDoNotChangeTheMode() {
        assertEquals("quality", Media3ThermalPolicy.constrain("quality", 0));
        assertEquals("performance", Media3ThermalPolicy.constrain("performance", 1));
        assertEquals("off", Media3ThermalPolicy.constrain("off", 1));
    }

    @Test public void moderateHeatLowersQualityButKeepsPerformance() {
        assertEquals("performance", Media3ThermalPolicy.constrain("quality", 2));
        assertEquals("performance", Media3ThermalPolicy.constrain("performance", 2));
    }

    @Test public void severeHeatDisablesAllEnhancement() {
        for (int status = 3; status <= 6; status++) {
            assertEquals("off", Media3ThermalPolicy.constrain("performance", status));
            assertEquals("off", Media3ThermalPolicy.constrain("quality", status));
        }
    }
}
