// Pages stay hidden (`pb-page[unresolved]`, the splash) until translations
// are loaded, so slow connections never show translation keys such as
// "historicaldocuments" in the menu (OP#1396). Needs pb-components
// 3.0.0-next-4.24 or later, where pb-page lowers the flag after i18n init.

describe("i18n reveal", () => {
    it("reveals the page only with translated menu labels", () => {
        // Hold back every locale file (app and pb-components' own) so the
        // translations arrive well after the page has rendered.
        cy.intercept({ method: "GET", url: /\/i18n\/.*\.json/ }, (req) => {
            req.on("response", (res) => {
                res.setDelay(1500);
            });
        }).as("locale");

        let atReveal;
        cy.visit("historicaldocuments/about-frus", {
            onBeforeLoad(win) {
                const observer = new win.MutationObserver(() => {
                    const page = win.document.querySelector("pb-page");
                    if (page && !page.hasAttribute("unresolved") && atReveal === undefined) {
                        atReveal = win.document.querySelector('[data-i18n="menu.frus"]').textContent;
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

        cy.wait("@locale");
        cy.get("pb-page").should("not.have.attr", "unresolved");
        cy.then(() => {
            expect(atReveal, "menu label when the page is revealed").to.equal(
                "Foreign Relations of the United States",
            );
        });
    });
});
