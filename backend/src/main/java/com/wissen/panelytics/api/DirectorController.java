package com.wissen.panelytics.api;

import com.wissen.panelytics.persistence.entity.DirectorEntity;
import com.wissen.panelytics.persistence.entity.PanelistEntity;
import com.wissen.panelytics.persistence.repository.DirectorRepository;
import com.wissen.panelytics.persistence.repository.PanelistRepository;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * Admin screen for Panel → Director mapping (architecture plan §0/§6):
 * "will start as a small admin-managed table inside Panelytics ... not a
 * live Zoho feed, since that API isn't available yet either." Swap this
 * out for a ZohoAdapter-backed sync once that access lands — StatsService
 * only ever reads from PanelistRepository, so nothing downstream changes.
 *
 * <p>Dormant: the dashboard has no screen for it yet and every panelist reads "Unassigned"
 * until the director API arrives. API-mode plug-in point for the panelist-to-director mapping;
 * the planned director sync writes through the same repositories.
 */
@RestController
@RequestMapping("/api/directors")
public class DirectorController {

    private final DirectorRepository directorRepository;
    private final PanelistRepository panelistRepository;

    public DirectorController(DirectorRepository directorRepository, PanelistRepository panelistRepository) {
        this.directorRepository = directorRepository;
        this.panelistRepository = panelistRepository;
    }

    public record DirectorRequest(String name) {
    }

    public record PanelistMappingRequest(String panelistName, Long directorId) {
    }

    @GetMapping
    public List<DirectorEntity> listDirectors() {
        return directorRepository.findAll();
    }

    @PostMapping
    public DirectorEntity createDirector(@RequestBody DirectorRequest request) {
        DirectorEntity director = new DirectorEntity();
        director.setName(request.name());
        return directorRepository.save(director);
    }

    @GetMapping("/mapping")
    public List<PanelistEntity> listMapping() {
        return panelistRepository.findAll();
    }

    @PostMapping("/mapping")
    public PanelistEntity upsertMapping(@RequestBody PanelistMappingRequest request) {
        PanelistEntity panelist = panelistRepository.findByNameIgnoreCase(request.panelistName())
                .orElseGet(() -> {
                    PanelistEntity p = new PanelistEntity();
                    p.setName(request.panelistName());
                    return p;
                });
        DirectorEntity director = directorRepository.findById(request.directorId())
                .orElseThrow(() -> new IllegalArgumentException("Unknown director id: " + request.directorId()));
        panelist.setDirector(director);
        return panelistRepository.save(panelist);
    }
}
