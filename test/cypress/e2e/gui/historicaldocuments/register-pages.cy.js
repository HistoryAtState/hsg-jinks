// A register's page breaks sit between its entries in the TEI, and the list
// passes only its entries, so the "[Page N]" links were dropped. Each now
// opens the first entry on its page, floated right as in prose (OP#1636).

describe("persons register page links (OP#1636)", () => {
    it("opens the first entry of each printed page with its page link", () => {
        cy.visit("historicaldocuments/frus1981-88v05/persons");
        cy.get("main li.tei-item a.hsg-facs-link").then(($a) => {
            const pages = [...$a].map((a) => a.textContent.trim());
            expect(pages.length, "page links in entries").to.be.at.least(6);
            expect(pages).to.include("[Page XXVI]");
            [...$a].forEach((a) => expect(a.closest("li").firstElementChild, a.textContent).to.eq(a));
        });
        cy.contains("main a.hsg-facs-link", "[Page XXVI]")
            .should("have.attr", "href", "pg_XXVI")
            .and("have.css", "float", "right")
            .and("have.css", "text-indent", "0px");
    });

    it("keeps each page link clear of its entry's text", () => {
        cy.visit("historicaldocuments/frus1981-88v05/persons");
        cy.get("main li.tei-item a.hsg-facs-link").each(($a) => {
            const link = $a[0].getBoundingClientRect();
            const range = document.createRange();
            range.selectNodeContents($a[0]);
            const text = range.getBoundingClientRect();
            expect(text.left, `${$a.text()} text inside its box`).to.be.at.least(link.left - 0.5);
        });
    });
});
