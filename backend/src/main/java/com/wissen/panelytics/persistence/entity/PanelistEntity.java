package com.wissen.panelytics.persistence.entity;

import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;

/**
 * A panelist and the director they currently report to. Flat by design for v1 (see the field
 * comment below); used by Group By Director, with "Unassigned" when no mapping exists.
 */
@Entity
@Table(name = "panelists")
public class PanelistEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    private String name;

    private boolean active = true;

    // Flat "current director" for v1, per the architecture plan's note on
    // slowly-changing dimensions — docs/archive/PRODUCTION_ARCHITECTURE_PLAN.md
    // §4 flags panelist_director_mapping as versioned for a *future*
    // iteration; this entity intentionally starts simple.
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "director_id")
    private DirectorEntity director;

    public Long getId() {
        return id;
    }

    public String getName() {
        return name;
    }

    public void setName(String name) {
        this.name = name;
    }

    public boolean isActive() {
        return active;
    }

    public void setActive(boolean active) {
        this.active = active;
    }

    public DirectorEntity getDirector() {
        return director;
    }

    public void setDirector(DirectorEntity director) {
        this.director = director;
    }
}
