package org.immregistries.ehr.fhir.client;

import ca.uhn.fhir.context.FhirContext;
import ca.uhn.fhir.rest.client.api.IGenericClient;
import ca.uhn.fhir.rest.client.interceptor.BasicAuthInterceptor;
import ca.uhn.fhir.rest.client.interceptor.BearerTokenAuthInterceptor;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/** A registry's credentials choose the client's authentication; its extra headers are parsed line by line. */
class EhrFhirClientFactoryAuthTest {

    private static EhrFhirClientFactory factory;

    @BeforeAll
    static void setUp() {
        factory = new EhrFhirClientFactory();
        factory.setFhirContext(FhirContext.forR4());
    }

    private static List<Class<?>> authInterceptors(IGenericClient client) {
        return client.getInterceptorService().getAllRegisteredInterceptors().stream()
                .<Class<?>>map(Object::getClass)
                .filter(type -> type == BasicAuthInterceptor.class || type == BearerTokenAuthInterceptor.class)
                .toList();
    }

    @Test
    void usesBasicAuthWithAUsername() {
        assertThat(authInterceptors(factory.newGenericClient("http://iis/fhir", "", "ehr", "secret")))
                .containsExactly(BasicAuthInterceptor.class);
    }

    @Test
    void usesTheTokenWithoutAUsername() {
        assertThat(authInterceptors(factory.newGenericClient("http://iis/fhir", "", "", "a.jwt.token")))
                .containsExactly(BearerTokenAuthInterceptor.class);
    }

    @Test
    void sendsNoCredentialsWithoutEither() {
        assertThat(authInterceptors(factory.newGenericClient("http://iis/fhir", "", "", ""))).isEmpty();
        assertThat(authInterceptors(factory.newGenericClient("http://iis/fhir", "", null, null))).isEmpty();
    }

    @Test
    void parsesOneHeaderPerLineKeepingColonsInTheValue() {
        List<String[]> headers = EhrFhirClientFactory.parseHeaders("X-Api-Key: abc123\r\n\n  Referer : http://ehr:8080/x \nNoValue\n: orphan value");

        assertThat(headers).extracting(h -> h[0] + "=" + h[1])
                .containsExactly("X-Api-Key=abc123", "Referer=http://ehr:8080/x", "NoValue=");
    }

    @Test
    void parsesNothingFromNoHeaders() {
        assertThat(EhrFhirClientFactory.parseHeaders(null)).isEmpty();
        assertThat(EhrFhirClientFactory.parseHeaders("")).isEmpty();
    }
}
