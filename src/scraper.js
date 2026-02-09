#!/usr/bin/env node
/**
 * Google Maps Reviews Scraper
 *
 * Scraper de reseñas de Google Maps usando Puppeteer.
 * Soporta configuración por YAML, CLI e interfaz interactiva.
 * Exporta reseñas a JSON/CSV y opcionalmente descarga imágenes.
 */

// --- Dependencias externas ---
const puppeteer = require( "puppeteer-extra" );
const StealthPlugin = require( "puppeteer-extra-plugin-stealth" );
const StandardLogManager = require( "./lib/log" );
const yargs = require( "yargs/yargs" );
const { hideBin } = require( "yargs/helpers" );
const axios = require( "axios" );
const dotenv = require( "dotenv" );
dotenv.config();

// --- Módulos locales ---
const utils = require( "./lib/utils" );

puppeteer.use( StealthPlugin() );

const FILE_NAME = "scrapper.js";

/**
 * Scraper principal de reseñas de Google Maps.
 * Orquesta navegación, extracción, descarga de imágenes y guardado.
 */
class GoogleMapsReviewsScraper
{
    /**
     * @param {Object} config - Configuración del scraper (url, headless, sortBy, etc.)
     * @param {string} runTimestamp - Marca temporal del run (para carpetas de salida)
     */
    constructor( config, runTimestamp )
    {
        this.config = config;
        this.runTimestamp = runTimestamp;
        this.logger = StandardLogManager;
        const url = new URL( this.config.url );
        this.placeId = url.searchParams.get( "q" )?.split( "place_id:" )[1];
        this.browser = null;
        this.page = null;
    }

    /** Lanza Chromium con Puppeteer y configura la página (viewport, UA, bloqueo de recursos). */
    async launchBrowser()
    {
        this.logger.info( "Launching browser", FILE_NAME, "launchBrowser" );
        this.browser = await puppeteer.launch( {
            headless: this.config.headless,
            args: [
                "--disable-dev-shm-usage",
                "--disable-software-rasterizer",
                "--disable-extensions"
            ]
        } );
        this.page = await this.browser.newPage();
        if ( this.config.blockResources )
        {
            await this.page.setRequestInterception( true );
            this.page.on( "request", async ( req ) =>
            {
                const type = req.resourceType();
                if ( ["image", "font", "media"].includes( type ) )
                {
                    return req.abort();
                }
                if ( req.url().includes( "listugcposts" ) )
                {
                    let requestFailed = true;
                    while ( requestFailed )
                    {
                        try
                        {
                            const response = await axios.get( req.url(), {
                                headers: {
                                    ...req.headers()
                                }
                            } ).then( response =>
                            {
                                return response;
                            } );
                            requestFailed = false;
                            req.respond( { body: response.data, status: response.status } );
                        }
                        catch ( error )
                        {
                            this.logger.warn( "Error requesting listugcposts", FILE_NAME, "launchBrowser", { error } );
                            await utils.sleep( 1000 );
                            requestFailed = true;
                        }
                    }
                }
                else
                {
                    req.continue();
                }
            } );
        }

        await this.page.setViewport( { width: 1280, height: 720 } );
        await this.page.setUserAgent( this.config.userAgent );
        this.logger.info( "Browser launched", FILE_NAME, "launchBrowser" );
    }

    /** Cierra el banner de consentimiento de cookies (botón "Aceptar todo"). */
    async dismissCookieConsent()
    {
        await this.page.keyboard.press( "PageDown" );
        this.logger.info( "Dismissing cookie consent", FILE_NAME, "dismissCookieConsent" );
        await this.page.waitForSelector( "button[aria-label*=\"Aceptar todo\"]", { timeout: 8000 } );
        await this.page.click( "button[aria-label*=\"Aceptar todo\"]" );
        await utils.sleep( 1000 );
        this.logger.info( "Cookie consent dismissed", FILE_NAME, "dismissCookieConsent" );
    }

    /** Navega a la URL de Google Maps y obtiene el nombre del negocio. */
    async navigateToUrl()
    {
        this.logger.info( "Navigating to Google Maps", FILE_NAME, "navigateToUrl" );
        await this.page.goto( this.config.url, {
            waitUntil: "domcontentloaded",
            timeout: this.config.timeout
        } );
        await utils.sleep( 2000 );
        await this.page.reload();
        await this.page.waitForSelector( "[role=\"main\"]", { timeout: 8000 } );
        const businessName = await this.page.evaluate( () =>
        {
            const heading = document.querySelector( "h1" );
            return heading ? heading.textContent : "Unknown Business";
        } );
        this.logger.info( `Business: ${businessName}`, FILE_NAME, "navigateToUrl" );
        this.config.businessName = businessName;
    }

    /** Abre la pestaña de reseñas en el panel lateral. */
    async clickReviewsTab()
    {
        this.logger.info( "Opening reviews tab", FILE_NAME, "clickReviewsTab" );
        await this.page.waitForSelector( "button[aria-label*=\"Reseñas\"]", { timeout: 8000 } );
        await this.page.click( "button[aria-label*=\"Reseñas\"]" );
        await utils.sleep( 1500 );
        this.logger.info( "Reviews tab opened", FILE_NAME, "clickReviewsTab" );
    }

    /** Establece el orden de las reseñas (más recientes, mejor valoradas, etc.). */
    async setSortOrder()
    {
        if ( this.config.sortBy === "relevance" )
        {
            return;
        }
        this.logger.info( `Sorting by ${this.config.sortBy}`, FILE_NAME, "setSortOrder" );
        try
        {
            await this.page.waitForSelector( "button[aria-label*=\"Ordenar reseñas\"]", { timeout: 5000 } );
            await this.page.click( "button[aria-label*=\"Ordenar reseñas\"]" );
            await utils.sleep( 1000 );
            const keywords = utils.getSortKeywords( this.config.sortBy );
            const clicked = await this.page.evaluate( ( keywords ) =>
            {
                const menuItems = document.querySelectorAll( "[role=\"menuitemradio\"]" );
                for ( const item of menuItems )
                {
                    const text = item.textContent || "";
                    if ( keywords.some( keyword => text.includes( keyword ) ) )
                    {
                        item.click();
                        return true;
                    }
                }
                return false;
            }, keywords );
            if ( clicked )
            {
                await utils.sleep( 2000 );
                this.logger.info( `Sorted by ${this.config.sortBy}`, FILE_NAME, "setSortOrder" );
            } else
            {
                this.logger.error( `Could not find sort option: ${this.config.sortBy}`, FILE_NAME, "setSortOrder" );
            }
        } catch ( error )
        {
            this.logger.error( `Sort error: ${error?.message}`, FILE_NAME, "setSortOrder", { error } );
        }
    }

    /** Obtiene el número total de reseñas mostrado en la UI. */
    async getTotalReviewCount()
    {
        try
        {
            await utils.sleep( 500 );
            const count = await this.page.evaluate( () =>
            {
                const selectors = [
                    ".fontBodySmall",
                    ".jANrlb .fontBodySmall",
                    "[jslog*=\"25991\"]"
                ];
                for ( const selector of selectors )
                {
                    const element = document.querySelector( selector );
                    if ( element && element.textContent )
                    {
                        const match = element.textContent.split( " reseñas" );
                        if ( match[0] )
                        {
                            return parseInt( match[0].replace( ".", "" ) );
                        }
                    }
                }
                return null;
            } );
            return count;
        } catch ( error )
        {
            this.logger.error( `Error getting review count: ${error.message}`, FILE_NAME, "getTotalReviewCount" );
            return null;
        }
    }

    /** Hace scroll en el panel de reseñas hasta cargar todas o alcanzar maxScrolls. */
    async scrollAndLoadReviews( targetCount )
    {
        let previousReviewCount = 0;
        let noChangeCount = 0;
        for ( let attempt = 0; attempt < this.config.maxScrolls; attempt++ )
        {
            const currentReviewCount = await this.page.evaluate( () =>
            {
                return document.querySelectorAll( ".jftiEf.fontBodyMedium[data-review-id]" ).length;
            } );
            if ( targetCount && currentReviewCount >= targetCount )
            {
                break;
            }
            await this.page.keyboard.press( "PageDown" );
            await utils.sleep( 80 );
            await this.page.keyboard.press( "PageDown" );
            await utils.sleep( 80 );
            await this.page.keyboard.press( "PageDown" );
            await utils.sleep( this.config.scrollDelay );
            try
            {
                await this.page.waitForSelector( ".jftiEf.fontBodyMedium[data-review-id] > *", { timeout: 8000 } );
            } catch ( error )
            {
                this.logger.info( "No more reviews found", FILE_NAME, "scrollAndLoadReviews", error );
                return true;
            }
            if ( currentReviewCount === previousReviewCount )
            {
                noChangeCount++;
                if ( noChangeCount >= 15 )
                {
                    break;
                }
            } else
            {
                noChangeCount = 0;
            }
            previousReviewCount = currentReviewCount;
        }
        return false;
    }

    /** Extrae datos de cada reseña visible (nombre, valoración, texto, fecha, imágenes, etc.). */
    async extractReviews()
    {
        this.logger.info( "Extracting review data", FILE_NAME, "extractReviews" );
        const reviews = await this.page.evaluate( async () =>
        {
            const reviewElements = document.querySelectorAll( ".jftiEf.fontBodyMedium[data-review-id]" );
            document.querySelectorAll( "button.w8nwRe.kyuRq" ).forEach( button =>
            {
                button.click();
            } );
            await new Promise( resolve => setTimeout( resolve, 2000 ) );
            const reviewData = [];
            reviewElements.forEach( review =>
            {
                try
                {
                    const reviewId = review.getAttribute( "data-review-id" ) || null;
                    const nameEl = review.querySelector( ".d4r55.fontTitleMedium" );
                    const name = nameEl ? nameEl.textContent.trim() : "Unknown";
                    let rating = 0;
                    const ratingTextEl = review.querySelector( ".kvMYJc[role=\"img\"]" );
                    if ( ratingTextEl )
                    {
                        const ratingText = ratingTextEl.getAttribute( "aria-label" );
                        const ratingMatch = ratingText.match( /(\d+)/ );
                        rating = ratingMatch ? parseInt( ratingMatch[1] ) : 0;
                    }
                    let foodRating = null;
                    let serviceRating = null;
                    let ambienceRating = null;
                    const otherRatingsElements = review.querySelectorAll( ".RfDO5c" );
                    for ( const otherRatingElement of otherRatingsElements )
                    {
                        const childElement = otherRatingElement.querySelector( "span" );
                        if ( childElement )
                        {
                            const childText = childElement.textContent.trim();
                            if ( childText.includes( "Comida:" ) )
                            {
                                foodRating = parseInt( childText.split( ":" )[1].trim() || 0 ) || null;
                            }
                            if ( childText.includes( "Servicio:" ) )
                            {
                                serviceRating = parseInt( childText.split( ":" )[1].trim() || 0 ) || null;
                            }
                            if ( childText.includes( "Ambiente:" ) )
                            {
                                ambienceRating = parseInt( childText.split( ":" )[1].trim() || 0 ) || null;
                            }
                        }
                    }
                    const reviewTextEl = review.querySelector( ".MyEned .wiI7pd" );
                    const text = reviewTextEl ? reviewTextEl.textContent?.replace( /\n/g, " " )?.trim() : "";
                    const dateEl = review.querySelector( ".DU9Pgb .xRkPPb, .rsqaWe" );
                    const date = dateEl ? dateEl.textContent.trim().replace( " on Google", "" ).replace( " on", "" ) : null;
                    const ownerResponseEl = review.querySelector( ".CDe7pd .wiI7pd" );
                    const ownerResponse = ownerResponseEl ? ownerResponseEl.textContent?.replace( /\n/g, " " )?.trim() : null;
                    const profilePicEl = review.querySelector( "button.WEBjve img.NBa7we" );
                    const profilePicture = profilePicEl ? profilePicEl.getAttribute( "src" ) : null;
                    const profileLinkEl = review.querySelector( "button.WEBjve" );
                    const profileUrl = profileLinkEl ? profileLinkEl.getAttribute( "data-href" ) : null;
                    const imageButtons = review.querySelectorAll( ".KtCyie button.Tya61d" );
                    const images = Array.from( imageButtons ).map( btn =>
                    {
                        const style = btn.getAttribute( "style" ) || "";
                        const decoded = style.replace( /&quot;/g, "\"" );
                        const match = decoded.match( /url\("([^"]+)"\)|url\('([^']+)'\)|url\(([^)]+)\)/ );
                        if ( match )
                        {
                            let url = match[1] || match[2] || match[3];
                            if ( url )
                            {
                                url = url.trim();
                                url = url.replace( /=w\d+-h\d+-p/g, "=s0" );
                                return url;
                            }
                        }
                        return null;
                    } ).filter( Boolean );
                    reviewData.push( {
                        reviewId,
                        name,
                        rating,
                        foodRating,
                        serviceRating,
                        ambienceRating,
                        text,
                        date,
                        ownerResponse,
                        profilePicture,
                        profileUrl,
                        images,
                        scrapedAt: new Date().toISOString()
                    } );
                    // eslint-disable-next-line no-unused-vars
                } catch ( error )
                {

                }
                review.remove();
            } );
            document.querySelectorAll( ".AyRUI" ).forEach( element =>
            {
                element.remove();
            } );
            document.querySelectorAll( ".TFQHme" ).forEach( element =>
            {
                element.remove();
            } );
            return reviewData;
        } );
        this.logger.info( `Extracted ${reviews.length} reviews`, FILE_NAME, "extractReviews" );
        return reviews;
    }

    /** Añade fecha ISO parseada a cada reseña (dateISO). */
    processDates( reviews )
    {
        return reviews.map( review => ( {
            ...review,
            dateISO: utils.parseRelativeDate( review.date )
        } ) );
    }

    /** Guarda reseñas en JSON, opcionalmente CSV, y metadatos del run. */
    async sendResultsToAPI( reviews )
    {
        this.logger.info( "Sending results to API", FILE_NAME, "sendResultsToAPI" );
        try
        {
            const response = await axios.post( `${process.env.CALLBACK_URL}`, { placeId: this.config.placeId, reviews } );
            this.logger.info( "Results sent to API", FILE_NAME, "sendResultsToAPI" );
            return response.data;
        } catch ( error )
        {
            this.logger.error( "Error sending results to API", FILE_NAME, "sendResultsToAPI", { error } );
        }
    }

    /** Flujo principal: init → browser → navegación → reseñas → extracción → guardado. */
    async scrape()
    {
        try
        {
            await this.launchBrowser();
            await this.navigateToUrl();
            await this.dismissCookieConsent();
            await this.navigateToUrl();
            await this.clickReviewsTab();
            await this.setSortOrder();
            const totalCount = await this.getTotalReviewCount();
            let currentCount = 0;
            const promises = [];
            await this.page.click( ".jftiEf.fontBodyMedium[data-review-id]" ).catch( () => { } );
            await utils.sleep( 300 );
            while ( currentCount <= totalCount )
            {
                const finished = await this.scrollAndLoadReviews( this.config.targetCount );
                if ( finished )
                {
                    break;
                }
                let reviews = await this.extractReviews();
                currentCount += reviews.length;
                promises.push( new Promise( async ( resolve ) =>
                {
                    reviews = this.processDates( reviews );
                    await this.sendResultsToAPI( reviews );
                    resolve();
                } ) );
                this.logger.info( `Progress: ${currentCount}/${totalCount}`, FILE_NAME, "scrape" );
            }
            await Promise.all( promises );
            this.logger.info( "Scraping completed successfully", FILE_NAME, "scrape" );
        } catch ( error )
        {
            this.logger.error( "Fatal error in scrape", FILE_NAME, "scrape", { error } );
        } finally
        {
            if ( this.browser )
            {
                await this.browser.close();
                this.logger.info( "Browser closed", FILE_NAME, "scrape" );
            }
        }
    }
}

/** Punto de entrada: parsea CLI, carga config, fusiona opciones y ejecuta el scraper. */
async function main()
{
    await StandardLogManager.initialize();
    const argv = yargs( hideBin( process.argv ) )
        .usage( "Usage: $0 [options]" )
        .option( "url", {
            alias: "u",
            type: "string",
            description: "Google Maps URL to scrape"
        } )
        .argv;

    if ( !utils.isValidGoogleMapsUrl( argv.url ) )
    {
        StandardLogManager.error( "Invalid Google Maps URL", FILE_NAME, "main" );
        process.exit( 1 );
    }
    const now = new Date();
    const runTimestamp = now.toISOString()
        .slice( 0, 16 )
        .replace( "T", "_" )
        .replace( /:/g, "-" );

    const config = {
        url: argv.url,
        headless: process.env.HEADLESS,
        timeout: process.env.TIMEOUT,
        sortBy: process.env.SORT_BY,
        maxScrolls: process.env.MAX_SCROLLS,
        scrollDelay: process.env.SCROLL_DELAY,
        targetCount: process.env.TARGET_COUNT,
        blockResources: process.env.BLOCK_RESOURCES,
        userAgent: process.env.USER_AGENT,
    };
    const scraper = new GoogleMapsReviewsScraper( config, runTimestamp );
    await scraper.scrape();
}

// Ejecutar main solo si se invoca directamente (node scraper.js)
if ( require.main === module )
{
    main().catch( error =>
    {
        StandardLogManager.error( "Unhandled error in main", FILE_NAME, "main", { error } );
        process.exit( 1 );
    } );
}

module.exports = GoogleMapsReviewsScraper;