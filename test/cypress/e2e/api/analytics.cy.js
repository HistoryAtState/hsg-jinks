// The site's analytics tags, ported from hsg-shell: Google Tag Manager,
// Google Analytics and the federal Digital Analytics Program. Pages carry
// them only when the request is for history.state.gov or one of its
// subdomains, so local and CI instances send nothing.

const tags = {
    "Tag Manager": "googletagmanager.com/gtm.js?id=",
    "Tag Manager (noscript)": "googletagmanager.com/ns.html?id=GTM-WBD65RCC",
    "Google Analytics": "googletagmanager.com/gtag/js?id=G-GWKX1LXFD1",
    "Digital Analytics Program": "dap.digitalgov.gov/Universal-Federated-Analytics-Min.js?agency=DOS",
};

const pages = {
    "the home page": { url: "/" },
    "a FRUS document": { url: "historicaldocuments/frus1861/d300" },
    "the 404 page": { url: "no-such-page", failOnStatusCode: false },
    "the 400 page": { url: "search?q=a&start=abc", failOnStatusCode: false },
};

describe("analytics tags", () => {
    Object.entries(pages).forEach(([name, page]) => {
        it(`${name}: none on this instance`, () => {
            cy.request(page).its("body").then((body) => {
                Object.entries(tags).forEach(([tag, src]) => {
                    expect(body, tag).not.to.contain(src);
                });
            });
        });

        ["history.state.gov", "test.history.state.gov"].forEach((host) => {
            it(`${name}: all of them for ${host}`, () => {
                cy.request({ ...page, headers: { Host: host } }).its("body").then((body) => {
                    Object.entries(tags).forEach(([tag, src]) => {
                        expect(body, tag).to.contain(src);
                    });
                });
            });
        });
    });

    it("not for other hosts that merely contain the name", () => {
        cy.request({ url: "/", headers: { Host: "history.state.gov.example.com" } })
            .its("body").should("not.contain", tags["Tag Manager"]);
    });
});
