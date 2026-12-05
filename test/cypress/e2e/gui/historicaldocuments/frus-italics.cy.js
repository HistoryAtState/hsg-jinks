// The series title, "Foreign Relations of the United States" or its short
// form "Foreign Relations", is set in italics in the headings and text of the series' own pages (OP#1611).
// It is <hi rend="italic"> in the TEI, which came out upright until
// hsg-theme.css styled the class. The abbreviation "FRUS" stays upright:
// on the pages this change edited, no occurrence of it is italic.

const PAGES = [
    "historicaldocuments/about-frus",
    "historicaldocuments/citing-frus",
    "historicaldocuments/quarterly-releases/2016-q3",
    "historicaldocuments/quarterly-releases/2018-q4",
];

// pages whose "FRUS" this change left upright
const UPRIGHT_FRUS = ["historicaldocuments/about-frus", "historicaldocuments/quarterly-releases/2018-q4"];

const textNodes = ($main, re) => {
    const doc = $main[0].ownerDocument;
    const walker = doc.createTreeWalker($main[0], NodeFilter.SHOW_TEXT);
    const found = [];
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        if (re.test(n.data)) {
            found.push({ text: n.data.trim().slice(0, 60), style: doc.defaultView.getComputedStyle(n.parentElement).fontStyle });
        }
    }
    return found;
};

describe("FRUS in italics", () => {
    PAGES.forEach((page) => it(`italicizes the series title on ${page}`, () => {
        cy.visit(page);
        cy.get("main h1", { timeout: 15000 }).should("be.visible");
        cy.get("main h1 .tei-hi").should("have.css", "font-style", "italic");
        cy.get("main").then(($main) => {
            const titles = textNodes($main, /Foreign Relations/);
            expect(titles.length, "series titles").to.be.at.least(1);
            expect(titles.filter((t) => t.style !== "italic").map((t) => t.text), "upright titles").to.deep.eq([]);
        });
    }));

    UPRIGHT_FRUS.forEach((page) => it(`leaves the abbreviation FRUS upright on ${page}`, () => {
        cy.visit(page);
        cy.get("main").then(($main) => {
            const frus = textNodes($main, /\bFRUS\b/);
            expect(frus.length, "FRUS").to.be.at.least(1);
            expect(frus.filter((t) => t.style === "italic").map((t) => t.text), "italic FRUS").to.deep.eq([]);
        });
    }));
});
