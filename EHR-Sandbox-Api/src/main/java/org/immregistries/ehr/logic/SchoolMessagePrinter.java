package org.immregistries.ehr.logic;

import org.immregistries.ehr.api.entities.EhrGroup;
import org.immregistries.ehr.api.entities.EhrPatient;
import org.immregistries.ehr.api.entities.Facility;
import org.immregistries.ehr.api.entities.embedabbles.EhrGroupCharacteristic;
import org.springframework.stereotype.Service;

import java.util.Comparator;
import java.util.List;
import java.util.Objects;
import java.util.Optional;

/**
 * Skeleton of the school class report: a school class (an EHR group with the
 * reserved code SCHOOL_CLASS_CODE) and its students, sent to the IIS as an
 * HL7v2 message still to be defined. For now it prints the MSH, a placeholder
 * for the class's own segment(s), and one PID per student. Not called by any
 * endpoint yet.
 *
 * The class's school data are group characteristics of SCHOOL_CLASS_SYSTEM,
 * one per field, as the UI saves them (ui/src/app/features/school-class/school-class.model.ts):
 * the codes below, the value as text, the school year as the period.
 */
@Service
public class SchoolMessagePrinter extends HL7printer {

    /** The group code marking a school class (the UI's SCHOOL_CLASS_CODE). */
    public static final String SCHOOL_CLASS_CODE = "SCHOOL_CLASS";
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

    /** TODO the message type (MSH-9) of the school class report, once defined. */
    static final String MESSAGE_TYPE = "TODO";
    /** TODO its message profile (MSH-21), once defined. */
    static final String PROFILE_ID = "TODO";

    public static boolean isSchoolClass(EhrGroup group) {
        return group != null && SCHOOL_CLASS_CODE.equals(group.getCode());
    }

    public String buildSchoolClassReport(Facility facility, EhrGroup schoolClass) {
        StringBuilder sb = new StringBuilder();
        createMSH(sb, MESSAGE_TYPE, PROFILE_ID, facility);
        printSchoolClass(sb, schoolClass);
        int count = 0;
        for (EhrPatient student : students(schoolClass)) {
            count++;
            printStudent(sb, student, count, facility);
        }
        return sb.toString();
    }

    /**
     * TODO the segment(s) carrying the class: school name and id, grade,
     * section, teacher, kind and subject, school year (see characteristic and
     * schoolYear). Prints nothing yet.
     */
    protected void printSchoolClass(StringBuilder sb, EhrGroup schoolClass) {
    }

    /** One student: their PID, as in a VXU. TODO any segment the report adds per student (e.g. enrollment). */
    protected void printStudent(StringBuilder sb, EhrPatient student, int pidCount, Facility facility) {
        printQueryPID(sb, student, pidCount);
    }

    /** The class's students, in a stable order (by id). */
    protected List<EhrPatient> students(EhrGroup schoolClass) {
        if (schoolClass.getPatientList() == null) {
            return List.of();
        }
        return schoolClass.getPatientList().stream()
                .sorted(Comparator.comparing(EhrPatient::getId, Comparator.nullsLast(Comparator.naturalOrder())))
                .toList();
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
