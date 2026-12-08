package com.sanye.admin.generator.util;

import com.sanye.admin.common.constant.GenConstants;
import com.sanye.admin.generator.domain.GenTable;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class VelocityUtilsTest {

    @Test
    void generatedFileNamesStayInsideDeclaredPackageAndModule() {
        GenTable table = new GenTable();
        table.setPackageName("com.sanye.admin.anime");
        table.setModuleName("anime");
        table.setBusinessName("catalog");
        table.setClassName("AnimeCatalog");

        assertEquals("main/java/com/sanye/admin/anime/domain/AnimeCatalog.java",
                VelocityUtils.getFileName("vm/java/domain.java.vm", table));
        assertEquals("main/resources/mapper/anime/AnimeCatalogMapper.xml",
                VelocityUtils.getFileName("vm/xml/mapper.xml.vm", table));
        assertEquals("vue/api/anime/catalog.js",
                VelocityUtils.getFileName("vm/js/api.js.vm", table));
        assertEquals("anime:catalog", VelocityUtils.getPermissionPrefix("anime", "catalog"));
    }

    @Test
    void templateListUsesOnlyKnownGeneratorCategories() {
        GenTable table = new GenTable();
        table.setTplCategory(GenConstants.TPL_CRUD);
        table.setTplWebType("element-plus-typescript");
        table.setOptions("{\"view\":false}");

        var templates = VelocityUtils.getTemplateList(table);
        assertTrue(templates.contains("vm/vue/v3ts/index.vue.vm"));
        assertTrue(templates.stream().noneMatch(name -> name.contains("..")));
    }
}
