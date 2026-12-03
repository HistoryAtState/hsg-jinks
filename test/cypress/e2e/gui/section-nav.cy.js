// Section and publication sidebars (OP#1571). A section is a top-level menu
// entry; its list in the left sidebar is the menu's dropdown, in its order
// and wording, plus pages the menu files elsewhere but whose address is in
// the section, plus pages with no menu entry. A publication's own contents
// come first, the section list below; landing pages show the section list
// alone. The entry whose address is the longest prefix of the page's is
// marked current.

const cases = [
    // [path, section label, current entry, contents label above it or null]
    ["/historicaldocuments", "Historical Documents", "Foreign Relations of the United States", null],
    ["/historicaldocuments/status-of-the-series", "Historical Documents", "Status of the Foreign Relations Series", null],
    ["/historicaldocuments/pre-1861", "Historical Documents", "Pre-1861 U.S. foreign relations materials", null],
    ["/historicaldocuments/frus1977-80v27/d1", "Historical Documents", "Foreign Relations of the United States", "Contents"],
    ["/departmenthistory", "Department History", "Overview", null],
    ["/departmenthistory/short-history/containmentandcoldwar", "Department History", "A Short History of the Department", "Contents"],
    ["/countries/afghanistan", "Guide to Countries", "Guide to Country Recognition and Relations", null],
    ["/countries/archives", "Guide to Countries", "World Wide Diplomatic Archives Index", null],
    ["/milestones/1750-1775", "More Resources", "Key Milestones", "Contents"],
    ["/education/modules/documents-intro", "More Resources", "Educational Resources", "Curriculum Modules"],
    ["/tags/people", "More Resources", "Browse Resources by Subject Tag", null],
    ["/about/faq", "About Us", "Frequently Asked Questions", null],
    ["/about/contact-us", "About Us", "Contact Us", null],
    ["/departmenthistory/people/kissinger-henry-a", "Department History", "Biographies of the Secretaries of State", null],
    ["/departmenthistory/people/bass-john-r", "Department History", "Principal Officers and Chiefs of Mission", null],
    ["/departmenthistory/people/by-name/a", "Department History", "Principal Officers and Chiefs of Mission", null],
];

describe("section navigation", () => {
    cases.forEach(([path, section, current, contents]) => {
        it(`${path}: ${section}, ${current} current`, () => {
            cy.visit(path);
            cy.get("aside.before .hsg-section-nav .hsg-sidebar-panel__title", { timeout: 15000 })
                .should("have.text", section);
            cy.get("aside.before .hsg-section-nav a[aria-current]").should("have.length", 1)
                .invoke("text").then((t) => expect(t.replace(/\s+/g, " ").trim()).to.equal(current));
            if (contents) {
                // the publication's contents come first, the section list last
                cy.get("aside.before").children().filter(":visible").first()
                    .should("contain.text", contents);
                cy.get("aside.before").children().filter(":visible").last()
                    .should("have.class", "hsg-section-nav");
            } else {
                cy.get("aside.before").children().filter(":visible").should("have.length", 1);
            }
        });
    });

    it("keeps the menu's italics", () => {
        cy.visit("/historicaldocuments/about-frus");
        cy.contains("aside.before .hsg-section-nav a", "About the Foreign Relations Series")
            .find("em").should("have.text", "Foreign Relations");
    });

    it("lists a page by its address, not the menu group that also lists it", () => {
        cy.visit("/departmenthistory");
        cy.contains("aside.before .hsg-section-nav a", "A Short History of the Department").should("exist");
        cy.visit("/tags");
        cy.get("aside.before .hsg-section-nav a").then(($a) => {
            const labels = [...$a].map((el) => el.textContent.trim());
            expect(labels).not.to.include("A Short History of the Department");
            expect(labels).not.to.include("Contact Us");
            expect(labels).not.to.include("Frequently Asked Questions");
        });
    });

    it("shows no section list on the home page or search", () => {
        cy.visit("/");
        cy.get(".hsg-section-nav").should("not.exist");
        cy.visit("/search/tips");
        cy.get(".hsg-section-nav").should("not.exist");
    });

    it("drops the Historical Documents card band", () => {
        cy.visit("/historicaldocuments/frus1977-80v27");
        cy.get(".hsg-historicaldocuments-nav").should("not.exist");
    });
});

describe("country related resources", () => {
    it("link a country's guide and its archives page, on articles only", () => {
        cy.visit("/countries/afghanistan");
        cy.get("aside.after #related-resources-heading").should("have.text", "Related Resources");
        cy.get('aside.after a[href$="/countries/archives/afghanistan"]').should("exist");
        cy.visit("/countries/archives/afghanistan");
        cy.get('aside.after a[href$="/countries/afghanistan"]').should("exist");
        cy.visit("/countries");
        cy.get("#related-resources-heading").should("not.exist");
        cy.visit("/countries/archives");
        cy.get("#related-resources-heading").should("not.exist");
    });

    it("leaves a gap between a publication's contents and the section list", () => {
        cy.viewport(1440, 900);
        cy.visit("/historicaldocuments/frus1981-88v05/d1");
        cy.get("aside.before nav.hsg-section-nav").then(($nav) => {
            const contents = $nav[0].previousElementSibling;
            expect($nav[0].getBoundingClientRect().top - contents.getBoundingClientRect().bottom).to.be.closeTo(24, 1);
        });
    });
});
