// The main column and both sidebars start at the same height: the first
// framed box or element with text in each sits at the top of its column (within 3px: inline text sits a
// little inside its line box).

const pages = [
    "/about",
    "/conferences",
    "/education/modules",
    "/departmenthistory/short-history/containmentandcoldwar",
    "/countries/afghanistan",
    "/historicaldocuments/about-frus",
    "/historicaldocuments/frus1977-80v27",
    "/historicaldocuments/frus1977-80v27/ch1",
    "/historicaldocuments/frus1977-80v27/d1",
    "/historicaldocuments/frus1977-80v27/persons",
];

// A box with its own background or top border (a card, a framed panel)
// is where the column visibly starts, whatever padding it has inside.
const isFramed = (el) => {
    const cs = getComputedStyle(el);
    return parseFloat(cs.borderTopWidth) > 0 || !/rgba\(0, 0, 0, 0\)|transparent/.test(cs.backgroundColor);
};

const hasOwnText = (el) => [...el.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim());

const firstTextOffset = (box) => {
    const top = box.getBoundingClientRect().top;
    let n = box;
    for (let i = 0; i < 12; i++) {
        const kids = [...n.children].filter((c) => c.getBoundingClientRect().height > 0);
        if (!kids.length || hasOwnText(n) || (n !== box && isFramed(n))) break;
        n = kids[0];
    }
    return { offset: n.getBoundingClientRect().top - top, el: `${n.tagName.toLowerCase()}.${[...n.classList].join(".")}` };
};

describe("column tops", () => {
    pages.forEach((path) => {
        it(`line up on ${path}`, () => {
            cy.viewport(1440, 900);
            cy.visit(path);
            cy.get(".sticky-layout > main").should("be.visible");
            cy.get(".sticky-layout > :is(main, aside)").filter(":visible").each(($col) => {
                if (!$col[0].children.length) return;
                const { offset, el } = firstTextOffset($col[0]);
                expect(Math.abs(offset), `${$col[0].tagName.toLowerCase()}.${$col[0].className}: ${el}`).to.be.at.most(3);
            });
        });
    });
});

// The title of a FRUS division is what the eye lines up with the sidebar
// tops, and a [Page N] link floated before it is not: the h1 itself
// starts at the top of the column (OP#1623).
describe("FRUS titles at the column top", () => {
    [
        "/historicaldocuments/frus1981-88v05/d1",
        "/historicaldocuments/frus1981-88v05/ch1",
        "/historicaldocuments/frus1981-88v05/persons",
        "/historicaldocuments/frus1981-88v05/terms",
        "/historicaldocuments/frus1977-80v27/d1",
    ].forEach((path) => it(path, () => {
        cy.viewport(1440, 900);
        cy.visit(path);
        cy.get(".sticky-layout > main h1").first().should("be.visible").then(($h1) => {
            const top = $h1[0].closest("main").getBoundingClientRect().top;
            const sidebar = $h1[0].ownerDocument.querySelector(".sticky-layout > aside.before > :not([hidden])");
            expect($h1[0].getBoundingClientRect().top - top, "h1 below the main column top").to.be.within(-1, 1);
            expect(sidebar.getBoundingClientRect().top - top, "left sidebar below the main column top").to.be.within(-1, 1);
        });
    }));
});
