package org.immregistries.ehr.logic;

import org.immregistries.ehr.api.entities.EhrGroup;
import org.immregistries.ehr.api.entities.EhrPatient;
import org.immregistries.ehr.api.entities.Facility;
import org.immregistries.ehr.api.entities.GroupMember;
import org.immregistries.ehr.api.entities.SchoolEnrollment;
import org.immregistries.ehr.api.entities.embedabbles.EhrGroupCharacteristic;
import org.apache.commons.lang3.StringUtils;
import org.springframework.stereotype.Service;

import java.util.Arrays;
import java.util.Date;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.function.Supplier;

/**
 * The school class message, one per student: a VXU^V04 of profile Z22 that
 * reports no vaccination (RXA CVX 998, NA) and carries the student's grade
 * in an OBX (LOINC 64990-5), after the roster prototype's field mapping.
 * The student's SchoolEnrollment adds OBXs for its periods, school year and
 * exit reason. Several of its fields are still open questions of that
 * prototype (the OQ-n below); the choices made for them are the EHR's, for now.
 *
 * The class's school data are group characteristics of SCHOOL_CLASS_SYSTEM,
 * one per field, as the UI saves them (ui/src/app/features/school-class/school-class.model.ts):
 * the codes below, the value as text, the school year as the period.
 */
@Service
public class SchoolMessagePrinter extends HL7printer {

    /** The group code marking a school class (the UI's SCHOOL_CLASS_CODE). */
    public static final String SCHOOL_CLASS_CODE = EhrGroup.SCHOOL_CLASS_CODE;
    /** The code system of a school class's characteristics. */
    public static final String SCHOOL_CLASS_SYSTEM = "urn:ehr-sandbox:school-class";

    /** "homeroom" or "course". */
    public static final String CLASS_KIND = "class-kind";
    /** A course's subject, e.g. Spanish. */
    public static final String SUBJECT = "subject";
    public static final String SCHOOL_NAME = "school-name";
    /** The school's identifier, e.g. its NCES id. */
    public static final String SCHOOL_ID = "school-id";
    /** CEDS grade code: PK, KG, 01 to 12. */
    public static final String GRADE = "grade";
    public static final String SECTION = "section";
    public static final String TEACHER = "teacher";
    /** Its period is the school year; its value a label such as 2026–2027. */
    public static final String SCHOOL_YEAR = "school-year";

    static final String MESSAGE_TYPE = "VXU^V04^VXU_V04";
    /** Z22, the VXU's: a roster profile identifier is still open (OQ-1). */
    static final String PROFILE_ID = "Z22";
    /** The type of the education-assigned student identifiers PID-3 also carries (OQ-5). */
    public static final String STUDENT_ID_TYPE = "PI";
    /** The grade observation: LOINC 64990-5 (OQ-4). */
    static final String GRADE_OBSERVATION = "64990-5^Grade in school, if applicable^LN";
    /** The enrollment's observations, local codes (OQ-8). */
    static final String ENROLLMENT_OBSERVATION = "ENROLLMENT^Enrollment period^L";
    static final String GRADE_PERIOD_OBSERVATION = "GRADE-PERIOD^Grade period^L";
    static final String SCHOOL_YEAR_OBSERVATION = "SCHOOL-YEAR^School year^L";
    static final String EXIT_REASON_OBSERVATION = "EXIT-REASON^Exit or withdrawal reason^L";
    /** ORC-3's filler order number, as nothing was administered. */
    static final String NOTHING_ADMINISTERED_ORDER = "9999";
    static final String NO_VACCINE = "998^No vaccine administered^CVX";
    static final String NO_AMOUNT = "999";

    /** Today, for the report's date; replaced in tests. */
    Supplier<Date> today = Date::new;

    public static boolean isSchoolClass(EhrGroup group) {
        return group != null && SCHOOL_CLASS_CODE.equals(group.getCode());
    }

    /**
     * The message reporting `student` in `schoolClass`, sent by `facility`:
     * MSH (MSH-22 the class's school identifier, else the facility's name;
     * OQ-2, OQ-3), the student's PID, and the class's ORC, RXA and OBX.
     */
    public String buildStudentMessage(Facility facility, EhrGroup schoolClass, EhrPatient student) {
        StringBuilder sb = new StringBuilder();
        String school = characteristic(schoolClass, SCHOOL_ID);
        if (StringUtils.isBlank(school) && facility != null) {
            school = StringUtils.defaultIfBlank(facility.getNameDisplay(), "");
        }
        createMSH(sb, MESSAGE_TYPE, PROFILE_ID, facility, school);
        printQueryPID(sb, student, 1);
        printSchoolClass(sb, schoolClass, student);
        return sb.toString();
    }

    /** PID-3: the MR, then each education-assigned identifier (type PI) as value^^^system^PI. */
    @Override
    protected void printPatientIdentifiers(StringBuilder sb, EhrPatient patient) {
        super.printPatientIdentifiers(sb, patient);
        if (patient.getIdentifiers() == null) {
            return;
        }
        patient.getIdentifiers().stream()
                .filter(Objects::nonNull)
                .filter(identifier -> STUDENT_ID_TYPE.equals(identifier.getType()))
                .forEach(identifier -> sb.append("~").append(StringUtils.defaultString(identifier.getValue()))
                        .append("^^^").append(StringUtils.defaultString(identifier.getSystem())).append("^").append(STUDENT_ID_TYPE));
    }

    /**
     * The class's segments: an ORC and an RXA reporting no vaccination, then
     * the grade OBX and, from the student's enrollment, one OBX per value it
     * has (OQ-8, local codes until a vocabulary is picked): the enrollment
     * period, the grade period, the school year (the student's own, else the
     * class's), each as a DR start^end, and the exit reason (CE). RXA-3 is the
     * report's date, today (OQ-7); the grade's OBX-14 its as-of date, the
     * school year's start, else today.
     */
    protected void printSchoolClass(StringBuilder sb, EhrGroup schoolClass, EhrPatient student) {
        String today = formatDate(this.today.get());
        Optional<SchoolEnrollment> enrollment = schoolClass.member(student.getId())
                .filter(SchoolEnrollment.class::isInstance)
                .map(SchoolEnrollment.class::cast);
        Optional<GroupMember> membership = schoolClass.member(student.getId());
        // ORC-1 RE, ORC-3 the filler order number, under the sender's patient identifiers' authority.
        segment(sb, "ORC", "RE", "", NOTHING_ADMINISTERED_ORDER + "^" + mrnAssigner(student));
        // RXA-1 0, RXA-2 1, RXA-3 date, RXA-5 no vaccine, RXA-6 999, RXA-20 NA, RXA-21 A (OQ-9).
        String[] rxa = new String[21];
        Arrays.fill(rxa, "");
        rxa[0] = "0";
        rxa[1] = "1";
        rxa[2] = today;
        rxa[4] = NO_VACCINE;
        rxa[5] = NO_AMOUNT;
        rxa[19] = "NA";
        rxa[20] = "A";
        segment(sb, "RXA", rxa);

        String yearStart = "";
        String yearEnd = "";
        if (enrollment.isPresent() && (enrollment.get().getSchoolYearStart() != null || enrollment.get().getSchoolYearEnd() != null)) {
            yearStart = formatDate(enrollment.get().getSchoolYearStart());
            yearEnd = formatDate(enrollment.get().getSchoolYearEnd());
        } else if (schoolYear(schoolClass).isPresent()) {
            yearStart = formatDate(schoolYear(schoolClass).get().getPeriodStart());
            yearEnd = formatDate(schoolYear(schoolClass).get().getPeriodEnd());
        }
        int setId = 0;
        obx(sb, ++setId, "CE", GRADE_OBSERVATION, gradeCode(characteristic(schoolClass, GRADE)),
                StringUtils.defaultIfBlank(yearStart, today));
        if (membership.isPresent() && (membership.get().getPeriodStart() != null || membership.get().getPeriodEnd() != null)) {
            obx(sb, ++setId, "DR", ENROLLMENT_OBSERVATION,
                    range(membership.get().getPeriodStart(), membership.get().getPeriodEnd()), "");
        }
        if (enrollment.isPresent() && (enrollment.get().getGradePeriodStart() != null || enrollment.get().getGradePeriodEnd() != null)) {
            obx(sb, ++setId, "DR", GRADE_PERIOD_OBSERVATION,
                    range(enrollment.get().getGradePeriodStart(), enrollment.get().getGradePeriodEnd()), "");
        }
        if (StringUtils.isNotBlank(yearStart) || StringUtils.isNotBlank(yearEnd)) {
            obx(sb, ++setId, "DR", SCHOOL_YEAR_OBSERVATION, yearStart + "^" + yearEnd, "");
        }
        if (enrollment.isPresent() && StringUtils.isNotBlank(enrollment.get().getExitReason())) {
            obx(sb, ++setId, "CE", EXIT_REASON_OBSERVATION, exitReasonCode(enrollment.get().getExitReason()), "");
        }
    }

    /** OBX-1 set id, OBX-2 type, OBX-3 observation, OBX-4 1, OBX-5 value, OBX-11 F, OBX-14 as-of date. */
    private static void obx(StringBuilder sb, int setId, String type, String observation, String value, String asOf) {
        String[] obx = new String[14];
        Arrays.fill(obx, "");
        obx[0] = String.valueOf(setId);
        obx[1] = type;
        obx[2] = observation;
        obx[3] = "1";
        obx[4] = value;
        obx[10] = "F";
        obx[13] = asOf;
        segment(sb, "OBX", obx);
    }

    /** A DR value: start^end, either may be empty. */
    private String range(Date start, Date end) {
        return formatDate(start) + "^" + formatDate(end);
    }

    /** The exit reasons the UI offers, as code and display (OQ-8: a local table until one is picked). */
    static final Map<String, String> EXIT_REASONS = Map.of(
            "transferred", "Transferred to another school",
            "graduated", "Graduated or completed",
            "moved", "Moved out of the area",
            "withdrawn", "Withdrawn",
            "deceased", "Deceased",
            "other", "Other");

    /** OBX-5's exit reason: code^display^L for a known one, else the text as its own code. */
    static String exitReasonCode(String reason) {
        return reason + "^" + EXIT_REASONS.getOrDefault(reason, "") + "^L";
    }

    private static final String[] ORDINALS = {"First", "Second", "Third", "Fourth", "Fifth", "Sixth",
            "Seventh", "Eighth", "Ninth", "Tenth", "Eleventh", "Twelfth"};

    /**
     * OBX-5's coded grade, local table (OQ-4): the class's CEDS grade as the
     * prototype's example writes it, 3^Third grade^L, KG^Kindergarten^L,
     * PK^Pre-kindergarten^L. Any other value is sent as its own code; none, as nothing.
     */
    static String gradeCode(String grade) {
        if (StringUtils.isBlank(grade)) {
            return "";
        }
        switch (grade) {
            case "PK":
                return "PK^Pre-kindergarten^L";
            case "KG":
                return "KG^Kindergarten^L";
            default:
                if (grade.matches("\\d{1,2}")) {
                    int number = Integer.parseInt(grade);
                    if (number >= 1 && number <= ORDINALS.length) {
                        return number + "^" + ORDINALS[number - 1] + " grade^L";
                    }
                }
                return grade + "^^L";
        }
    }

    private static void segment(StringBuilder sb, String name, String... fields) {
        sb.append(name);
        for (String field : fields) {
            sb.append("|").append(field);
        }
        sb.append("\r");
    }

    /** The value of a school characteristic (CLASS_KIND, GRADE…), "" when the class has none. */
    public static String characteristic(EhrGroup schoolClass, String code) {
        return find(schoolClass, code).map(EhrGroupCharacteristic::getValue).orElse("");
    }

    /** The school year characteristic, whose period start and end are the year's. */
    public static Optional<EhrGroupCharacteristic> schoolYear(EhrGroup schoolClass) {
        return find(schoolClass, SCHOOL_YEAR);
    }

    private static Optional<EhrGroupCharacteristic> find(EhrGroup schoolClass, String code) {
        if (schoolClass.getEhrGroupCharacteristics() == null) {
            return Optional.empty();
        }
        return schoolClass.getEhrGroupCharacteristics().stream()
                .filter(Objects::nonNull)
                .filter(c -> SCHOOL_CLASS_SYSTEM.equals(c.getCodeSystem()) && code.equals(c.getCodeValue()))
                .findFirst();
    }
}
