// Slow connections must never show translation keys such as
// "historicaldocuments" in the menu (OP#1396). Since OP#1522 the server
// renders the menu labels in English, so they are right in the delivered
// HTML, before and regardless of any locale file.

const PAGE = "historicaldocuments/about-frus";
const FRUS_LABEL = "Foreign Relations of the United States";

describe("i18n reveal", () => {
    it("delivers the menu with its English labels, no translation keys", () => {
        cy.request(PAGE).then(({ status, body }) => {
            expect(status).to.eq(200);
            const doc = new DOMParser().parseFromString(body, "text/html");
            const nav = doc.querySelector("nav.usa-nav");
            expect(nav, "header navigation").not.to.be.null;
            expect(nav.querySelectorAll("pb-i18n, [data-i18n]")).to.have.length(0);
            expect(nav.querySelector("#submenu-historicaldocuments a").innerHTML.trim())
                .to.contain(`<em>${FRUS_LABEL}</em>`);
        });
    });

    it("reveals the page with the menu labels already in place", () => {
        // Hold back every locale file so it arrives well after the page has
        // rendered; the labels must not depend on it.
        cy.intercept({ method: "GET", url: /\/i18n\/.*\.json/ }, (req) => {
            req.on("response", (res) => {
                res.setDelay(1500);
            });
        });

        let atReveal;
        cy.visit(PAGE, {
            onBeforeLoad(win) {
                const observer = new win.MutationObserver(() => {
                    const page = win.document.querySelector("pb-page");
                    if (page && !page.hasAttribute("unresolved") && atReveal === undefined) {
                        atReveal = win.document
                            .querySelector("#submenu-historicaldocuments .usa-nav__submenu-item a")
                            .textContent.trim();
                        observer.disconnect();
                    }
                });
                observer.observe(win.document, {
                    subtree: true,
                    attributes: true,
                    attributeFilter: ["unresolved"],
                });
            },
        });

        cy.get("pb-page").should("not.have.attr", "unresolved");
        cy.then(() => {
            expect(atReveal, "menu label when the page is revealed").to.equal(FRUS_LABEL);
        });
    });
});
