package com.wissen.panelytics.config;

import org.yaml.snakeyaml.Yaml;

import java.io.InputStream;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Maps the "skill" value SkillExtractor already produced (round-marker
 * stripped from the Excel "Interview Set Name" column, e.g. "Spaceship
 * Java") onto one or more clean skill names for API display — backed by
 * {@code skill-display-names.yml} on the classpath so the mapping can be
 * edited without touching code. Purely cosmetic: applied only at the API
 * DTO boundary (see AggregatedRowResponse/InterviewDetailResponse), so
 * grouping/aggregation and the row-expansion drill-down upstream still key
 * off the single raw extracted skill string untouched.
 *
 * <p>A skill maps to a <em>list</em>, not a single name, because one
 * Interview Set Name can genuinely cover more than one skill at once (e.g.
 * "Power Apps and Power BI") — a panelist/interview can span multiple
 * skills, and collapsing that into one joined string would lose it for
 * anything that wants to treat skills as distinct tags.
 *
 * <p>Any skill with no entry in the config passes through unchanged as a
 * single-element list — a new "Interview Set Name" value never disappears,
 * it just shows its raw form until someone adds a mapping for it.
 */
public final class SkillDisplayNameMapper {

    private static final String CONFIG_RESOURCE = "skill-display-names.yml";
    private static final Map<String, List<String>> DISPLAY_NAMES = load();

    private SkillDisplayNameMapper() {
    }

    public static List<String> toDisplayNames(String skill) {
        if (skill == null) return List.of();
        return DISPLAY_NAMES.getOrDefault(skill, List.of(skill));
    }

    @SuppressWarnings("unchecked")
    private static Map<String, List<String>> load() {
        try (InputStream in = SkillDisplayNameMapper.class.getClassLoader().getResourceAsStream(CONFIG_RESOURCE)) {
            if (in == null) return Collections.emptyMap();
            Object root = new Yaml().load(in);
            if (!(root instanceof Map)) return Collections.emptyMap();
            Object mappingsNode = ((Map<String, Object>) root).get("mappings");
            if (!(mappingsNode instanceof Map)) return Collections.emptyMap();

            Map<String, List<String>> result = new LinkedHashMap<>();
            ((Map<String, Object>) mappingsNode).forEach((key, value) -> {
                if (key == null || value == null) return;
                result.put(key.toString(), toStringList(value));
            });
            return Collections.unmodifiableMap(result);
        } catch (Exception e) {
            throw new IllegalStateException("Failed to load " + CONFIG_RESOURCE, e);
        }
    }

    /** A mapping value is either a single scalar or a YAML list — normalize both to a List<String>. */
    private static List<String> toStringList(Object value) {
        if (value instanceof List<?> list) {
            return list.stream().filter(v -> v != null).map(Object::toString).toList();
        }
        return List.of(value.toString());
    }
}
