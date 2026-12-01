// The masthead logo links to the home page (OP#1523). Behind the proxy
// (X-Forwarded-Host set) the context path is "", and the link used to render
// as href="", which a browser resolves to the current page.

describe("masthead logo link", () => {
    const root = Cypress.config("baseUrl").replace(/\/$/, "");
    const appPath = new URL(root).pathname.replace(/\/$/, "");
    const proxied = { "X-Forwarded-Host": "history.example.org" };

    const logoHrefs = (url, headers) =>
        cy.request({ url, headers }).then(({ body }) => {
            const doc = new DOMParser().parseFromString(body, "text/html");
            const links = [...doc.querySelectorAll(".usa-logo a")];
            expect(links, "logo links").to.have.length.at.least(1);
            return links.map((link) => link.getAttribute("href"));
        });

    // The inline menu of a page other than the landing page, and the cached
    // /menu fragment, which must render the same markup.
    ["countries", "menu"].forEach((path) => {
        it(`links to ${appPath}/ when accessed directly (${path})`, () => {
            logoHrefs(`${root}/${path}`, {}).each((href) => expect(href).to.eq(`${appPath}/`));
        });

        it(`links to / behind the proxy (${path})`, () => {
            logoHrefs(`${root}/${path}`, proxied).each((href) => expect(href).to.eq("/"));
        });
    });
});
