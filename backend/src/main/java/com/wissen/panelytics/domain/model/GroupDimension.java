package com.wissen.panelytics.domain.model;

/**
 * The original tool only ever grouped by (Panelist, Skill, Round). This
 * enum is what makes StatsAggregator generalize to Group By Director and
 * Group By Skill without duplicating the aggregation math per view.
 */
public enum GroupDimension {
    PANELIST,
    SKILL,
    ROUND,
    DIRECTOR
}
