import { getWatchlist, saveToWatchlist, searchGames } from './api.js'
import { renderGames } from './ui.js'

const filters = document.querySelector('#filters')
const gamesGrid = document.querySelector('#games-grid')
const status = document.querySelector('#status')
const main = document.querySelector('main')

function filterByTier(games, tier) {
    if (!tier) return games
    const tiers = ['native', 'platinum', 'gold', 'silver', 'bronze', 'borked']
    const minimumRank = tiers.indexOf(tier)

    return games.filter((game) => {
        const actualTier = game.protonDB?.tier
        if (!actualTier) return false
        const actualRank = tiers.indexOf(actualTier)
        return actualTier === tier || (
            minimumRank >= 0 &&
            actualRank >= 0 &&
            actualRank <= minimumRank
        )
    })
}

async function loadGames() {
    const formData = new FormData(filters)
    const title = String(formData.get('title') || '').trim()
    const rawMaxPrice = String(formData.get('maxPrice') || '').trim()
    const maxPrice = rawMaxPrice === '' ? undefined : rawMaxPrice
    const tier = String(formData.get('tier') || '')
    const watchlistOnly = formData.get('watchlistOnly') === 'on'

    if (!title && !watchlistOnly) {
        status.textContent = 'Enter a title to search the catalog, or enable Watchlist only to see all saved games.'
        gamesGrid.replaceChildren()
        return
    }

    status.textContent = 'Searching games and loading compatibility data…'
    try {
        const result = watchlistOnly
            ? { games: await getWatchlist({ title, maxPrice, linuxTier: tier }), warnings: {} }
            : await searchGames({ title, maxPrice })
        const visibleGames = watchlistOnly
            ? result.games.map((game) => ({ ...game, inWatchlist: true }))
            : filterByTier(result.games, tier)

        renderGames(visibleGames, gamesGrid)

        const warningMessages = Object.values(result.warnings || {})
        if (warningMessages.length) {
            status.textContent = warningMessages.join(' ')
        } else if (visibleGames.length) {
            status.textContent = `${visibleGames.length} game${visibleGames.length === 1 ? '' : 's'} found.`
        } else {
            status.textContent = 'No games found with the selected filters.'
        }
    } catch (error) {
        gamesGrid.replaceChildren()
        status.textContent = error.message || 'Unable to load games. Check that the local server is running.'
    }
}

filters.addEventListener('submit', (event) => {
    event.preventDefault()
    loadGames()
})

filters.addEventListener('reset', () => {
    setTimeout(loadGames, 0)
})

gamesGrid.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-save-game]')
    if (!button) return

    const card = button.closest('.game-card')
    const game = JSON.parse(card.dataset.game)
    button.disabled = true
    button.textContent = 'Saving…'
    try {
        await saveToWatchlist(game)
        button.textContent = 'In watchlist'
        button.removeAttribute('data-save-game')
    } catch (error) {
        button.disabled = false
        button.textContent = 'Add to watchlist'
        status.textContent = error.message || 'Could not save this game.'
    }
})

main.hidden = false
status.textContent = 'Search for a game to see its USD price and Linux compatibility.'