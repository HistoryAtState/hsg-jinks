// Social media cards (OP#1659): the Open Graph and X card tags link
// previews read. They are fetched with cy.request, as a preview service
// fetches a page, without running its scripts.

const tags = (path, headers = {}) =>
    cy.request({ url: path, headers }).its("body").then((html) => {
        const doc = new DOMParser().parseFromString(html, "text/html");
        const all = [...doc.head.querySelectorAll("meta[property^='og:'], meta[name^='twitter:']")];
        const byKey = {};
        all.forEach((meta) => {
            const key = meta.getAttribute("property") || meta.getAttribute("name");
            (byKey[key] = byKey[key] || []).push(meta.getAttribute("content"));
        });
        return byKey;
    });

const one = (byKey, key) => {
    expect(byKey[key], key).to.have.length(1);
    return byKey[key][0];
};

describe("social media cards", () => {
    it("are on the home page, titled with the site's name", () => {
        tags("/").then((t) => {
            expect(one(t, "og:site_name")).to.equal("Office of the Historian");
            expect(one(t, "og:type")).to.equal("website");
            expect(one(t, "og:title")).to.equal("Office of the Historian");
            expect(one(t, "og:url")).to.match(/\/$/);
            expect(one(t, "og:image")).to.match(/^https?:\/\/.+\/resources\/images\/social-card\.png$/);
            expect(one(t, "og:image:type")).to.equal("image/png");
            expect(one(t, "og:image:width")).to.equal("1200");
            expect(one(t, "og:image:height")).to.equal("630");
            expect(one(t, "og:image:alt")).to.contain("Department of State");
            expect(one(t, "twitter:card")).to.equal("summary_large_image");
            expect(one(t, "twitter:site")).to.equal("@HistoryAtState");
            // the home page's description is only the site's name
            expect(t["og:description"]).to.be.undefined;
        });
    });

    it("take a FRUS document's heading as the title and its place as the description", () => {
        tags("historicaldocuments/frus1981-88v05/d10").then((t) => {
            expect(one(t, "og:title")).to.equal("Memorandum From Secretary of State Shultz to President Reagan");
            expect(one(t, "og:description")).to.match(/^Document 10 of Foreign Relations of the United States, 1981–1988, Volume V/);
            expect(one(t, "og:url")).to.match(/\/historicaldocuments\/frus1981-88v05\/d10$/);
        });
    });

    it("take other pages' title without the site's name", () => {
        tags("departmenthistory/people/shultz-george-pratt").then((t) => {
            const title = one(t, "og:title");
            expect(title).to.contain("George Pratt Shultz");
            expect(title).not.to.contain("Office of the Historian");
            expect(one(t, "og:url")).to.match(/\/departmenthistory\/people\/shultz-george-pratt$/);
        });
    });

    it("point to an image the app serves", () => {
        tags("/").then((t) => {
            cy.request({ url: one(t, "og:image"), encoding: "binary" }).then((res) => {
                expect(res.status).to.equal(200);
                expect(res.headers["content-type"]).to.contain("image/png");
            });
        });
    });

    // nginx keeps one cached copy of a page for every history.state.gov host,
    // so a copy rendered for the test site is what live readers get: its
    // cards must name the live site, not the test host, which refuses them.
    it("name history.state.gov behind the test site's proxy", () => {
        tags("historicaldocuments/frus-history", { "X-Forwarded-Host": "test.history.state.gov" }).then((t) => {
            expect(one(t, "og:url")).to.equal("https://history.state.gov/historicaldocuments/frus-history");
            expect(one(t, "og:image")).to.equal("https://history.state.gov/resources/images/social-card.png");
        });
    });

    it("name history.state.gov behind the live site's proxy, without the proxy's port", () => {
        tags("historicaldocuments/frus-history", { "X-Forwarded-Host": "history.state.gov:7443" }).then((t) => {
            expect(one(t, "og:url")).to.equal("https://history.state.gov/historicaldocuments/frus-history");
        });
    });

    it("follow any other proxied host, without its port", () => {
        tags("historicaldocuments/frus-history", { "X-Forwarded-Host": "history.example.org:6443" }).then((t) => {
            expect(one(t, "og:url")).to.equal("https://history.example.org/historicaldocuments/frus-history");
            expect(one(t, "og:image")).to.equal("https://history.example.org/resources/images/social-card.png");
        });
    });

    it("leave the query string out of the address", () => {
        tags("search?q=cuba").then((t) => {
            expect(one(t, "og:url")).to.match(/\/search$/);
        });
    });
});
