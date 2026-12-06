// Covers the user story "Arrive at a conference section via deep link"
// (OP#1116): landing directly on a division page (e.g. from a search engine
// or a shared link) still renders complete chrome, and malformed/unknown ids
// 404 for real rather than serving a 200 error page or a wrong-but-plausible
// one -- the same id()-whitespace-tokenization guard as
// hsgapi:is-exact-division (modules/hsg-api.xql), reused here as
// confapi:is-exact-division (modules/conferences-api.xql).
//
// baseUrl: see the note in ../document-view.cy.js.

const CONFERENCE = "conferences/2010-southeast-asia";
const CONFERENCE_TITLE = "The American Experience in Southeast Asia, 1946-1975";
const SECTION_PATH = `${CONFERENCE}/secretary-clinton`;
const SECTION_TITLE = "Opening Address by Secretary of State Hillary Rodham Clinton";

describe("direct deep link to a conference section", () => {
    it("renders complete on first load: heading, prose, and the video embed", () => {
        cy.visit(SECTION_PATH);
        cy.get("main h1").should("contain.text", SECTION_TITLE);
        cy.get("main .usa-prose").should("exist");
        // The conference's videos are TEI media on YouTube
        // (HistoryAtState/conferences#59, OP#1637), rendered by
        // hsg-jinks.odd as a youtube-nocookie player and a link (OP#1640).
        cy.get("main iframe[src='https://www.youtube-nocookie.com/embed/9NTgVKhFne4']").should("exist");
        cy.contains("main .hsg-video__link a", "on YouTube")
            .should("have.attr", "href", "https://www.youtube.com/watch?v=9NTgVKhFne4");
        cy.request(SECTION_PATH).its("body").should("not.match", /brightcove/i);
    });

    it("lines the video up with the text, without the figure's side margins", () => {
        cy.visit(SECTION_PATH);
        cy.get("main figure:has(.hsg-video)").then(($fig) => {
            const fig = $fig[0].getBoundingClientRect();
            const prose = Cypress.$("main .usa-prose p").first()[0].getBoundingClientRect();
            expect(fig.left).to.be.closeTo(prose.left, 1);
        });
    });

    it("breadcrumb shows Home > Conferences > conference > section, each crumb navigable", () => {
        cy.visit(SECTION_PATH);
        cy.get('nav[aria-label="breadcrumb"] ul:not(:empty) li').then(($lis) => {
            const texts = Cypress._.map($lis, (li) => li.textContent.replace(/\s+/g, " ").trim());
            expect(texts).to.deep.equal([
                "Home",
                "Conferences",
                CONFERENCE_TITLE,
                SECTION_TITLE,
            ]);
        });
        cy.get('nav[aria-label="breadcrumb"] li').last()
            .should("have.attr", "aria-current", "page")
            .find("a")
            .should("not.exist");

        cy.get('nav[aria-label="breadcrumb"]').contains("a", "Home").click();
        cy.location("pathname").should("match", /\/(index\.html)?$/);
    });

    it("the TOC sidebar lists every top-level article, with my section's top-level ancestor highlighted", () => {
        cy.visit(SECTION_PATH);
        // The TOC is flat -- top-level articles only (PR review, #1099): a
        // nested division like this one has no entry of its own, so its
        // top-level container ("Videos and Transcripts") is what's current.
        cy.get("nav[aria-label='Table of contents'] a").should("have.length", 5);
        cy.get("nav[aria-label='Table of contents'] a.usa-current")
            .should("have.attr", "aria-current", "page")
            .and("contain.text", "Videos and Transcripts");
    });
});

describe("malformed or unknown ids 404 for real", () => {
    it("unknown conference id: 404 status, not a 200 error page", () => {
        cy.request({ url: "conferences/1999-does-not-exist", failOnStatusCode: false }).then(
            (resp) => expect(resp.status).to.eq(404),
        );
    });

    it("unknown section id within a real conference: 404", () => {
        cy.request({
            url: `${CONFERENCE}/no-such-section`,
            failOnStatusCode: false,
        }).then((resp) => expect(resp.status).to.eq(404));
    });

    it("whitespace-tokenized id (id()'s multi-node bug): 404, not a crash or a silent match", () => {
        cy.request({
            url: `${CONFERENCE}/program%20photos`,
            failOnStatusCode: false,
        }).then((resp) => expect(resp.status).to.eq(404));
    });

    it("trailing-space id (id()'s single-node bug): 404, not silently served as the base id", () => {
        cy.request({
            url: `${CONFERENCE}/program%20`,
            failOnStatusCode: false,
        }).then((resp) => expect(resp.status).to.eq(404));
    });
});
