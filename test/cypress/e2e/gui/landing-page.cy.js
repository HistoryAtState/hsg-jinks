// StandardJS, should-style assertions
// GUI tests for the HSG landing page (app-owned — skip-listed in config.json,
// replaces the generated demo-landing spec)

// The read-only tests share one visit; the grid layout tests resize the window.
describe('HSG Landing Page', { testIsolation: false }, () => {
  const visit = () => {
    cy.visit('/')
    cy.get('body').should('be.visible')
  }

  before(visit)

  describe('Structure', () => {
    it('loads without the error template', () => {
      cy.title().should('not.be.empty').and('not.contain', 'Ooops')
    })

    it('has the landing page layout class', () => {
      cy.get('pb-page').should('have.class', 'landing-layout')
    })

    it('shows no demo sections', () => {
      cy.get('[class*="highlight-card"]').should('not.exist')
      cy.get('.team-members').should('not.exist')
    })
  })

  describe('Banner', () => {
    it('shows no flag, the office logo carries it', () => {
      cy.get('.usa-banner__header-flag').should('not.be.visible')
    })
  })

  describe('Hero', () => {
    // OP#1532 dropped the title band, OP#1561 the photo band.
    it('has no title band, mission statement or action link', () => {
      cy.get('section.hero-title').should('not.exist')
      cy.get('section.hero').should('not.exist')
      cy.contains('a', 'Read More About Us').should('not.exist')
    })

    it('keeps a page heading for screen readers', () => {
      cy.get('h1').should('have.length', 1).and('have.class', 'usa-sr-only')
        .and('contain', 'Office of the Historian')
    })

    // OP#1561: no hero image either; Latest News follows the header directly.
    it('shows no hero image', () => {
      cy.get('.hero-media').should('not.exist')
      cy.get('.page-header').then(($header) => {
        const headerBottom = $header[0].getBoundingClientRect().bottom
        cy.get('.section-news').should(($news) => {
          expect($news[0].getBoundingClientRect().top).to.be.closeTo(headerBottom, 1)
        })
      })
    })

    it('has no separate intro band', () => {
      cy.get('.section-intro').should('not.exist')
    })
  })

  describe('Latest Publications', () => {
    it('is not shown', () => {
      cy.get('.section-publications').should('not.exist')
    })
  })

  describe('Latest News', () => {
    // Requires the carousel data package (/db/apps/carousel) in the test
    // instance; the section is hidden gracefully when it is missing. The
    // tests check layout and behaviour only; card counts are never fixed.
    const rest = (path) => new URL(`/exist/rest/db/apps/carousel/data/${path}`, Cypress.config('baseUrl')).href
    const withNews = (fn) => {
      cy.get('body').then(($body) => {
        if ($body.find('.section-news').length === 0) {
          cy.log('carousel package not installed — section hidden')
          return
        }
        fn()
      })
    }
    // The topics' links, in display-order.xml order.
    const displayOrderLinks = () =>
      cy.request(rest('display-order/display-order.xml')).then(({ body }) => {
        const ids = [...new DOMParser().parseFromString(body, 'application/xml').querySelectorAll('topic-id')]
          .map((el) => el.textContent.trim())
        const links = []
        ids.forEach((id) => {
          cy.request(rest(`entries/${id}.xml`)).then(({ body: entry }) => {
            links.push(new DOMParser().parseFromString(entry, 'application/xml').querySelector('link').textContent.trim())
          })
        })
        return cy.wrap(links)
      })

    // Pending: reads display-order.xml over eXist's REST interface, which
    // live instances behind a proxy do not expose.
    it.skip('renders the display-order.xml topics, in that order', () => {
      withNews(() => {
        displayOrderLinks().then((links) => {
          cy.get('.section-news .usa-card h3.usa-card__heading a').should('have.length', links.length).then(($a) => {
            const hrefs = [...$a].map((el) => el.getAttribute('href'))
            hrefs.forEach((href, i) => expect(href).to.match(new RegExp(`${Cypress._.escapeRegExp(links[i])}$`)))
          })
        })
      })
    })

    it('styles the section heading like the sidebar labels, on a rule across the cards', () => {
      withNews(() => {
        cy.viewport(1280, 800)
        cy.get('#latest-news-heading')
          .should('have.css', 'font-family').and('match', /^"?Public Sans/)
        cy.get('#latest-news-heading')
          .should('have.css', 'font-size', '20px')
          .and('have.css', 'font-weight', '700')
          .and('have.css', 'text-transform', 'none')
          .and('have.css', 'color', 'rgb(11, 71, 120)')
        // larger than the cards' own headings
        cy.get('#latest-news-heading').then(($h) => {
          const card = Cypress.$('.hsg-news__card .usa-card__heading')[0]
          expect(parseFloat(getComputedStyle($h[0]).fontSize)).to.be.greaterThan(parseFloat(getComputedStyle(card).fontSize))
        })
        cy.get('#latest-news-heading').parent('.section-header')
          .should('have.css', 'border-bottom', '2px solid rgb(11, 71, 120)')
          .then(($header) => {
            cy.get('.hsg-news__card .usa-card__container').then(($cards) => {
              const header = $header[0].getBoundingClientRect()
              const first = $cards[0].getBoundingClientRect()
              const third = $cards[2].getBoundingClientRect()
              // the rule spans the first row of cards and sits right above it
              expect(header.left).to.be.closeTo(first.left, 1)
              expect(header.right).to.be.closeTo(third.right, 1)
              expect(first.top - header.bottom).to.be.within(0, 32)
            })
          })
      })
    })

    it('gives every card a cover, a linked heading and a Read more button to the same page, and no date (OP#1552)', () => {
      withNews(() => {
        cy.get('.section-news .usa-card').should('exist').each(($card) => {
          cy.wrap($card).find('.usa-card__img img').should('have.attr', 'src').and('not.be.empty')
          cy.wrap($card).find('h3.usa-card__heading a').invoke('attr', 'href').then((href) => {
            expect(href).to.not.be.empty
            cy.wrap($card).find('a.hsg-news__more').should('have.attr', 'href', href).and('have.text', 'Read more')
            cy.wrap($card).find('.usa-card__footer').invoke('text').invoke('trim').should('eq', 'Read more')
          })
        })
      })
    })

    it('links every card image to the same page as its heading, without a second tab stop', () => {
      withNews(() => {
        cy.get('.section-news .usa-card').should('exist').each(($card) => {
          const href = $card.find('h3.usa-card__heading a').attr('href')
          cy.wrap($card).find('a.hsg-news__img-link').should('have.attr', 'href', href)
            .and('have.attr', 'tabindex', '-1')
            .and('have.attr', 'aria-hidden', 'true')
            .find('img').should('have.attr', 'src').and('not.be.empty')
        })
      })
      cy.get('.section-news a.hsg-news__img-link').first().invoke('attr', 'href').then((href) => {
        cy.get('.section-news a.hsg-news__img-link').first().click()
        cy.location('pathname').should('eq', new URL(href, 'http://x').pathname)
        cy.go('back')
      })
    })

    // OP#1569: white behind the image; Read more at the right, at its own
    // width, on phones as on desktop.
    ;[390, 1440].forEach((width) => {
      it(`shows white image frames and a right-aligned Read more at ${width}px`, () => {
        cy.viewport(width, 900)
        cy.visit('/')
        withNews(() => {
          cy.get('.section-news .usa-card').each(($card) => {
            expect(getComputedStyle($card.find('.usa-card__img')[0]).backgroundColor).to.eq('rgb(255, 255, 255)')
            const footer = $card.find('.usa-card__footer')[0]
            const button = $card.find('a.hsg-news__more')[0].getBoundingClientRect()
            const edge = footer.getBoundingClientRect().right - parseFloat(getComputedStyle(footer).paddingRight)
            expect(button.right, 'button right edge').to.be.closeTo(edge, 1)
            expect(button.width, 'button width').to.be.lessThan(footer.getBoundingClientRect().width / 2)
          })
        })
      })
    })

    it('is a grid without carousel controls or script', () => {
      withNews(() => {
        cy.get('.section-news').should('not.have.attr', 'aria-roledescription')
        cy.get('.section-news .usa-card').should('not.have.attr', 'aria-roledescription')
        cy.get('.section-news button').should('not.exist')
        cy.get('script[src*="landing-carousel"]').should('not.exist')
      })
    })

    it('keeps its cards white', () => {
      withNews(() => {
        cy.get('.section-news .usa-card__container').first()
          .should('have.css', 'background-color', 'rgb(255, 255, 255)')
      })
    })

    describe('grid layout', { testIsolation: true }, () => {
      beforeEach(visit)

      // Cards per row at each USWDS breakpoint: phone 1, tablet 2, desktop 3.
      ;[
        ['phone', 390, 844, 1],
        ['tablet', 800, 1000, 2],
        ['desktop', 1280, 900, 3]
      ].forEach(([name, width, height, perRow]) => {
        it(`wraps into rows of ${perRow} on a ${name}, without horizontal overflow`, () => {
          cy.viewport(width, height)
          withNews(() => {
            cy.get('.section-news .usa-card').should('be.visible').then(($cards) => {
              const tops = [...$cards].map((el) => Math.round(el.getBoundingClientRect().top))
              expect(tops.filter((top) => top === tops[0])).to.have.length(Math.min(perRow, $cards.length))
            })
            cy.get('.section-news .usa-card-group').then(($group) => {
              expect($group[0].scrollWidth).to.be.at.most($group[0].clientWidth)
            })
            // Scoped to the cards: the footer's grid row overflows on its own.
            cy.get('.section-news .usa-card').each(($card) => {
              expect($card[0].getBoundingClientRect().right).to.be.at.most(width)
            })
          })
        })
      })
    })
  })
})

// OP#1535: no landing-only band color; the Latest News band shows the same
// page background as an interior page.
describe('HSG Landing Page background', () => {
  // The first ancestor-or-self with a painted background color.
  const effectiveBackground = ($el) => {
    for (let el = $el[0]; el; el = el.parentElement) {
      const bg = el.ownerDocument.defaultView.getComputedStyle(el).backgroundColor
      if (bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent') return bg
    }
    return null
  }

  it('shows the default page background behind Latest News', () => {
    cy.visit('about')
    cy.get('body').then(($body) => {
      const pageBackground = $body[0].ownerDocument.defaultView.getComputedStyle($body[0]).backgroundColor
      expect(pageBackground).not.to.equal('rgb(255, 255, 255)')
      cy.visit('/')
      cy.get('body').then(($landing) => {
        if ($landing.find('.section-news').length === 0) {
          cy.log('carousel package not installed — section hidden')
          return
        }
        cy.get('.section-news').then(($news) => {
          expect(effectiveBackground($news)).to.equal(pageBackground)
        })
      })
    })
  })

  it('labels each news card with its type as plain gray text, not a tag', () => {
    cy.visit('')
    cy.get('.hsg-news .usa-tag').should('not.exist')
    cy.get('.hsg-news__card .hsg-news__type').first()
      .should('have.css', 'background-color', 'rgba(0, 0, 0, 0)')
      .and('have.css', 'color', 'rgb(92, 92, 92)')
      .and('have.css', 'text-transform', 'uppercase')
      .invoke('text').should('match', /\S/)
  })
})
