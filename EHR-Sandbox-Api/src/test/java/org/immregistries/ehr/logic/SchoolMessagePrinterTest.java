package org.immregistries.ehr.logic;

import org.immregistries.codebase.client.CodeMap;
import org.immregistries.ehr.CodeMapManager;
import org.immregistries.ehr.api.entities.EhrGroup;
import org.immregistries.ehr.api.entities.EhrPatient;
import org.immregistries.ehr.api.entities.Facility;
import org.immregistries.ehr.api.entities.SchoolEnrollment;
import org.immregistries.ehr.api.entities.embedabbles.EhrGroupCharacteristic;
import org.immregistries.ehr.api.entities.embedabbles.EhrHumanName;
import org.immregistries.ehr.api.entities.embedabbles.EhrIdentifier;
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
import java.util.GregorianCalendar;
import java.util.LinkedHashSet;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.lenient;

/** The school class message, one per student: a Z22 VXU reporting no vaccination, with the grade in an OBX. */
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

    private static Date date(int year, int month, int day) {
        return new GregorianCalendar(year, month - 1, day).getTime();
    }

    private static EhrIdentifier identifier(String type, String system, String value) {
        EhrIdentifier identifier = new EhrIdentifier();
        identifier.setType(type);
        identifier.setSystem(system);
        identifier.setValue(value);
        return identifier;
    }

    private List<String> segments(Facility facility, EhrGroup group, EhrPatient student) {
        lenient().when(codeMapManager.getCodeMap()).thenReturn(codeMap);
        printer.today = () -> date(2026, 10, 26);
        return Arrays.asList(printer.buildStudentMessage(facility, group, student).split("\r"));
    }

    private static Facility clinic() {
        Facility facility = new Facility();
        facility.setId(1);
        facility.setNameDisplay("Clinic");
        return facility;
    }

    @Test
    void reportsTheStudentsGradeInAZ22VxuWithoutVaccination() {
        EhrPatient ada = student(4, "Ada", "Lovelace");
        ada.getIdentifiers().add(identifier("MR", "EXAMPLE-SIS", "SIS-000001"));
        ada.getIdentifiers().add(identifier("PI", "EXAMPLE-SEA", "900000001"));
        EhrGroupCharacteristic year = characteristic(SchoolMessagePrinter.SCHOOL_CLASS_SYSTEM, SchoolMessagePrinter.SCHOOL_YEAR, "2026–2027");
        year.setPeriodStart(date(2026, 9, 1));
        EhrGroup group = schoolClass(
                characteristic(SchoolMessagePrinter.SCHOOL_CLASS_SYSTEM, SchoolMessagePrinter.SCHOOL_ID, "EXAMPLE-SCHOOL-0456"),
                characteristic(SchoolMessagePrinter.SCHOOL_CLASS_SYSTEM, SchoolMessagePrinter.GRADE, "03"),
                year);
        group.addMember(group.newMember(student(9, "Grace", "Hopper")));
        group.addMember(group.newMember(ada));

        List<String> segments = segments(clinic(), group, ada);

        // The class's year has no end here; the student's enrollment has no fields yet.
        assertThat(segments).extracting(s -> s.substring(0, 3)).containsExactly("MSH", "PID", "ORC", "RXA", "OBX", "OBX");
        String[] msh = segments.get(0).split("\\|", -1);
        assertThat(msh[8]).isEqualTo("VXU^V04^VXU_V04");
        assertThat(msh[20]).isEqualTo("Z22^CDCPHINVS");
        assertThat(msh[21]).isEqualTo("EXAMPLE-SCHOOL-0456");
        assertThat(segments.get(1).split("\\|", -1)[3]).isEqualTo("SIS-000001^^^EXAMPLE-SIS^MR~900000001^^^EXAMPLE-SEA^PI");
        assertThat(segments.get(1)).contains("Lovelace^Ada").doesNotContain("Hopper");
        assertThat(segments.get(2)).isEqualTo("ORC|RE||9999^EXAMPLE-SIS");
        assertThat(segments.get(3)).isEqualTo("RXA|0|1|20261026||998^No vaccine administered^CVX|999||||||||||||||NA|A");
        assertThat(segments.get(4)).isEqualTo("OBX|1|CE|64990-5^Grade in school, if applicable^LN|1|3^Third grade^L||||||F|||20260901");
        assertThat(segments.get(5)).isEqualTo("OBX|2|DR|SCHOOL-YEAR^School year^L|1|20260901^||||||F|||");
    }

    @Test
    void fallsBackToTheFacilityAndTodayWhenTheClassSaysNothing() {
        EhrPatient grace = student(9, "Grace", "Hopper");

        List<String> segments = segments(clinic(), schoolClass(), grace);

        assertThat(segments.get(0).split("\\|", -1)[21]).isEqualTo("Clinic");
        assertThat(segments.get(1).split("\\|", -1)[3]).isEqualTo("9^^^EHR^MR");
        assertThat(segments.get(2)).isEqualTo("ORC|RE||9999^EHR");
        assertThat(segments.get(4)).isEqualTo("OBX|1|CE|64990-5^Grade in school, if applicable^LN|1|||||||F|||20261026");
    }

    @Test
    void reportsTheStudentsEnrollmentOneObxPerValue() {
        EhrPatient ada = student(4, "Ada", "Lovelace");
        EhrGroupCharacteristic year = characteristic(SchoolMessagePrinter.SCHOOL_CLASS_SYSTEM, SchoolMessagePrinter.SCHOOL_YEAR, "2026–2027");
        year.setPeriodStart(date(2026, 9, 1));
        year.setPeriodEnd(date(2027, 6, 15));
        EhrGroup group = schoolClass(characteristic(SchoolMessagePrinter.SCHOOL_CLASS_SYSTEM, SchoolMessagePrinter.GRADE, "KG"), year);
        SchoolEnrollment enrollment = (SchoolEnrollment) group.addMember(group.newMember(ada));
        enrollment.setPeriodStart(date(2026, 9, 1));
        enrollment.setPeriodEnd(date(2027, 1, 31));
        enrollment.setGradePeriodStart(date(2026, 8, 25));
        enrollment.setSchoolYearStart(date(2026, 8, 20));
        enrollment.setSchoolYearEnd(date(2027, 6, 1));
        enrollment.setExitReason("01909");

        List<String> segments = segments(clinic(), group, ada);

        assertThat(segments.subList(4, segments.size())).containsExactly(
                "OBX|1|CE|64990-5^Grade in school, if applicable^LN|1|KG^Kindergarten^L||||||F|||20260820",
                "OBX|2|DR|ENROLLMENT^Enrollment period^L|1|20260901^20270131||||||F|||",
                "OBX|3|DR|GRADE-PERIOD^Grade period^L|1|20260825^||||||F|||",
                "OBX|4|DR|SCHOOL-YEAR^School year^L|1|20260820^20270601||||||F|||",
                "OBX|5|CE|EXIT-REASON^Exit or withdrawal reason^L|1|01909^Transferred to a public school in a different state^CEDS||||||F|||");
    }

    @Test
    void codesAnExitReasonAsCedsOrAnUnknownOneAsItself() {
        assertThat(SchoolMessagePrinter.exitReasonCode("73064")).isEqualTo("73064^Died^CEDS");
        assertThat(SchoolMessagePrinter.exitReasonCode("09999")).isEqualTo("09999^Other^CEDS");
        assertThat(SchoolMessagePrinter.exitReasonCode("expelled")).isEqualTo("expelled^^L");
        assertThat(SchoolMessagePrinter.EXIT_REASONS).hasSize(38);
    }

    @Test
    void codesTheGradeAsTheProfilesExample() {
        assertThat(SchoolMessagePrinter.gradeCode("PK")).isEqualTo("PK^Pre-kindergarten^L");
        assertThat(SchoolMessagePrinter.gradeCode("KG")).isEqualTo("KG^Kindergarten^L");
        assertThat(SchoolMessagePrinter.gradeCode("01")).isEqualTo("1^First grade^L");
        assertThat(SchoolMessagePrinter.gradeCode("12")).isEqualTo("12^Twelfth grade^L");
        assertThat(SchoolMessagePrinter.gradeCode("13")).isEqualTo("13^^L");
        assertThat(SchoolMessagePrinter.gradeCode("UG")).isEqualTo("UG^^L");
        assertThat(SchoolMessagePrinter.gradeCode("")).isEmpty();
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
}
