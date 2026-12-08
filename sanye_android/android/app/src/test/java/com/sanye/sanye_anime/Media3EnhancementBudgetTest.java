package com.sanye.sanye_anime;

import static org.junit.Assert.*;
import org.junit.Test;

public class Media3EnhancementBudgetTest {
    @Test public void shortOrMinorDropBurstsDoNotChangeTheSelectedMode() {
        Media3EnhancementBudget budget = new Media3EnhancementBudget();
        assertEquals("quality", budget.observe("quality", 1_000, 2, 30));
        assertEquals("quality", budget.observe("quality", 3_000, 3, 30));
        assertEquals("quality", budget.observe("quality", 5_999, 2, 30));
        assertEquals("quality", budget.observe("quality", 6_001, 1, 30));
    }

    @Test public void sustainedDropsStepDownAndOriginalVideoStaysStable() {
        Media3EnhancementBudget budget = new Media3EnhancementBudget();
        assertEquals("quality", budget.observe("quality", 1_000, 10, 30));
        assertEquals("performance", budget.observe("quality", 6_001, 30, 30));
        assertEquals("performance", budget.observe("performance", 7_000, 10, 30));
        assertEquals("off", budget.observe("performance", 12_001, 30, 30));
        assertEquals("off", budget.observe("off", 20_000, 100, 30));
    }

    @Test public void unknownFpsUsesConservativeThirtyFrameBudget() {
        Media3EnhancementBudget budget = new Media3EnhancementBudget();
        assertEquals("quality", budget.observe("quality", 10, 4, Float.NaN));
        assertEquals("performance", budget.observe("quality", 5_011, 20, Float.NaN));
    }
}
