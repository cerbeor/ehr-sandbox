package org.immregistries.ehr.logic;

import org.immregistries.codebase.client.CodeMap;
import org.immregistries.codebase.client.generated.Code;
import org.immregistries.codebase.client.generated.CodeStatus;
import org.immregistries.codebase.client.reference.CodesetType;
import org.immregistries.ehr.CodeMapManager;
import org.immregistries.ehr.api.entities.Facility;
import org.immregistries.ehr.api.entities.Tenant;
import org.immregistries.ehr.api.entities.embedabbles.EhrAddress;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.RepeatedTest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;

import java.util.List;
import java.util.stream.Collectors;
import java.util.stream.IntStream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class FullRandomGeneratorFacilityTest {

    @Mock
    private CodeMapManager codeMapManager;
    @Mock
    private CodeMap codeMap;
    @InjectMocks
    private FullRandomGenerator generator;

    private static Code code(String value, String status) {
        Code code = new Code();
        code.setValue(value);
        CodeStatus codeStatus = new CodeStatus();
        codeStatus.setStatus(status);
        code.setCodeStatus(codeStatus);
        return code;
    }

    private static Tenant tenant(String name) {
        Tenant tenant = new Tenant();
        tenant.setNameDisplay(name);
        return tenant;
    }

    @BeforeEach
    void codes() {
        when(codeMapManager.getCodeMap()).thenReturn(codeMap);
        when(codeMap.getCodesForTable(CodesetType.FACILITY_TYPE)).thenReturn(List.of(
                code("PRI", "Valid"), code("PRIVATE", "Deprecated"), code("PUB", "Valid"), code("PUBLIC", "Deprecated")));
    }

    @RepeatedTest(5)
    void fillsANameATypeAndAnAddressButNoIdentifier() {
        Tenant tenant = tenant("Clinic");
        Facility facility = generator.randomFacility(tenant);

        assertThat(facility.getTenant()).isSameAs(tenant);
        assertThat(facility.getNameDisplay()).isNotBlank();
        assertThat(facility.getType()).isIn("PRI", "PUB");
        assertThat(facility.getIdentifiers()).isEmpty();
        assertThat(facility.getAddresses()).hasSize(1);
        EhrAddress address = facility.getAddresses().iterator().next();
        assertThat(address.getAddressLine1()).isNotBlank();
        assertThat(address.getAddressCity()).isNotBlank();
        assertThat(address.getAddressState()).hasSize(2);
        assertThat(address.getAddressZip()).isNotBlank();
        assertThat(address.getAddressCountry()).isEqualTo("USA");
    }

    @Test
    void offersDeprecatedTypesToAPainPerduTenantOnly() {
        assertThat(typesOver(tenant("Clinic_painperdu"))).contains("PRIVATE", "PUBLIC");
        assertThat(typesOver(tenant("Clinic"))).containsOnly("PRI", "PUB");
    }

    @Test
    void titleCasesTheHospitalName() {
        assertThat(FullRandomGenerator.titleCase("FAYETTE COUNTY MEMORIAL HOSPITAL")).isEqualTo("Fayette County Memorial Hospital");
        assertThat(FullRandomGenerator.titleCase("ST. MARY'S HEALTH-CARE (NORTH)")).isEqualTo("St. Mary's Health-Care (North)");
        String name = generator.randomFacility(tenant("Clinic")).getNameDisplay();
        assertThat(name).isNotEqualTo(name.toUpperCase());
    }

    @Test
    void leavesTheTypeEmptyWithoutCodes() {
        when(codeMap.getCodesForTable(CodesetType.FACILITY_TYPE)).thenReturn(List.of());
        assertThat(generator.randomFacility(tenant("Clinic")).getType()).isEmpty();
    }

    private List<String> typesOver(Tenant tenant) {
        return IntStream.range(0, 200).mapToObj(i -> generator.randomFacility(tenant).getType()).distinct().collect(Collectors.toList());
    }
}
