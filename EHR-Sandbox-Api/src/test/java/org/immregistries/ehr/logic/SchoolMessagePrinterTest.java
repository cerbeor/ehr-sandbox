package org.immregistries.ehr.logic;

import org.immregistries.codebase.client.CodeMap;
import org.immregistries.ehr.CodeMapManager;
import org.immregistries.ehr.api.entities.EhrGroup;
import org.immregistries.ehr.api.entities.EhrPatient;
import org.immregistries.ehr.api.entities.Facility;
import org.immregistries.ehr.api.entities.embedabbles.EhrGroupCharacteristic;
import org.immregistries.ehr.api.entities.embedabbles.EhrHumanName;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

import java.util.Arrays;
import java.util.Date;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.lenient;

/** The school class report's skeleton: MSH, then a PID per student; the class's own segment is still to write. */
@ExtendWith(MockitoExtension.class)
class SchoolMessagePrinterTest {

    @Mock
    CodeMapManager codeMapManager;
    @Mock
    CodeMap codeMap;
    @InjectMocks
    SchoolMessagePrinter printer;

    /** Tenant flavors (ProcessingFlavor) are read from the current request: none here. */
    @BeforeEach
    void request() {
        RequestContextHolder.setRequestAttributes(new ServletRequestAttributes(new MockHttpServletRequest()));
    }

    @AfterEach
    void noRequest() {
        RequestContextHolder.resetRequestAttributes();
    }

    private static EhrPatient student(int id, String first, String last) {
        EhrPatient patient = new EhrPatient();
        patient.setId(id);
        EhrHumanName name = new EhrHumanName();
        name.setNameFirst(first);
        name.setNameLast(last);
        patient.addName(name);
        return patient;
    }

    private static EhrGroupCharacteristic characteristic(String system, String code, String value) {
        EhrGroupCharacteristic characteristic = new EhrGroupCharacteristic();
        characteristic.setCodeSystem(system);
        characteristic.setCodeValue(code);
        characteristic.setValue(value);
        return characteristic;
    }

    private static EhrGroup schoolClass(EhrGroupCharacteristic... characteristics) {
        EhrGroup group = new EhrGroup();
        group.setName("5th grade A");
        group.setCode(SchoolMessagePrinter.SCHOOL_CLASS_CODE);
        group.setEhrGroupCharacteristics(new LinkedHashSet<>(Arrays.asList(characteristics)));
        return group;
    }

    @Test
    void printsTheHeaderThenOnePidPerStudentInIdOrder() {
        lenient().when(codeMapManager.getCodeMap()).thenReturn(codeMap);
        Facility facility = new Facility();
        facility.setId(1);
        facility.setNameDisplay("Clinic");
        EhrGroup group = schoolClass();
        group.setPatientList(new LinkedHashSet<>(List.of(student(9, "Grace", "Hopper"), student(4, "Ada", "Lovelace"))));

        List<String> segments = Arrays.asList(printer.buildSchoolClassReport(facility, group).split("\r"));

        assertThat(segments).extracting(s -> s.substring(0, 3)).containsExactly("MSH", "PID", "PID");
        assertThat(segments.get(0).split("\\|")[8]).isEqualTo(SchoolMessagePrinter.MESSAGE_TYPE);
        assertThat(segments.get(1)).startsWith("PID|1|").contains("Lovelace^Ada");
        assertThat(segments.get(2)).startsWith("PID|2|").contains("Hopper^Grace");
    }

    @Test
    void readsTheSchoolCharacteristicsAsTheUiSavesThem() {
        EhrGroupCharacteristic year = characteristic(SchoolMessagePrinter.SCHOOL_CLASS_SYSTEM, SchoolMessagePrinter.SCHOOL_YEAR, "2026–2027");
        year.setPeriodStart(new Date());
        EhrGroup group = schoolClass(
                characteristic("urn:other", SchoolMessagePrinter.GRADE, "99"),
                characteristic(SchoolMessagePrinter.SCHOOL_CLASS_SYSTEM, SchoolMessagePrinter.GRADE, "05"),
                year);

        assertThat(SchoolMessagePrinter.characteristic(group, SchoolMessagePrinter.GRADE)).isEqualTo("05");
        assertThat(SchoolMessagePrinter.characteristic(group, SchoolMessagePrinter.TEACHER)).isEmpty();
        assertThat(SchoolMessagePrinter.schoolYear(group)).contains(year);
        assertThat(SchoolMessagePrinter.isSchoolClass(group)).isTrue();
        assertThat(SchoolMessagePrinter.isSchoolClass(new EhrGroup())).isFalse();
    }

    @Test
    void aClassWithoutStudentsHasOnlyItsHeader() {
        lenient().when(codeMapManager.getCodeMap()).thenReturn(codeMap);
        EhrGroup group = schoolClass();
        group.setPatientList(Set.of());

        assertThat(printer.buildSchoolClassReport(new Facility(), group).split("\r")).hasSize(1);
    }
}
