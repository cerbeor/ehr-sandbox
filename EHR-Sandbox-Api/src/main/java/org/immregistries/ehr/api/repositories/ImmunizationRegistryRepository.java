package org.immregistries.ehr.api.repositories;

import org.immregistries.ehr.api.entities.ImmunizationRegistry;
import org.springframework.data.domain.Sort;
import org.springframework.data.repository.CrudRepository;
import org.springframework.transaction.annotation.Transactional;

import java.util.Optional;

public interface ImmunizationRegistryRepository extends CrudRepository<ImmunizationRegistry, Integer> {
    Iterable<ImmunizationRegistry> findByUserId(Integer userId);

    Iterable<ImmunizationRegistry> findByUserId(Integer userId, Sort sort);

    Optional<ImmunizationRegistry> findByUserIdAndIsDefaultTrue(Integer userId);

    Optional<ImmunizationRegistry> findByUserIdAndIisFhirUrl(Integer userId, String iisFhirUrl);

    Boolean existsByIdAndUserId(Integer id, Integer userId);

    Optional<ImmunizationRegistry> findByIdAndUserId(Integer id, Integer userId);

    Boolean existsByNameAndUserId(String name, Integer userId);

    Optional<ImmunizationRegistry> findByNameAndUserId(String name, Integer userId);

    /**
     * A derived delete loads the entity then removes it, so it needs a transaction.
     */
    @Transactional
    void deleteByIdAndUserId(Integer id, Integer userId);
}