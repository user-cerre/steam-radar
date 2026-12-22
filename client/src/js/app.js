import { getWatchlist, removeFromWatchlist, saveToWatchlist, searchGames } from './api.js'
import { renderGames } from './ui.js'

const filters = document.querySelector('#filters')
const filterPanel = filters.querySelector('.filter-panel')
const gamesGrid = document.querySelector('#games-grid')
const status = document.querySelector('#status')
const pending = new Set()
let visibleGames = []
let appliedFilters
let generation = 0

function render() {
    renderGames(visibleGames, gamesGrid, { watchlistOnly: appliedFilters.watchlistOnly, pending })
}

function filterByTier(games, tier) {
    if (!tier) return games
    // The tier list is ordered from best to worst, so a selected rank includes better ranks.
    const tiers = ['native', 'platinum', 'gold', 'silver', 'bronze']
    const minimumRank = tiers.indexOf(tier)

    return games.filter((game) => {
        // Some games have no ProtonDB report, so they cannot match a specific tier.
        const actualTier = game.protonDB?.tier
        if (!actualTier) return false
        const actualRank = tiers.indexOf(actualTier)
        return minimumRank >= 0 && actualRank >= 0 && actualRank <= minimumRank
    })
}

function readFilters() {
    const formData = new FormData(filters)
    const title = String(formData.get('title') || '').trim()
    const rawMaxPrice = String(formData.get('maxPrice') || '').trim()
    const maxPrice = rawMaxPrice === '' ? undefined : rawMaxPrice
    const tier = String(formData.get('tier') || '')
    const watchlistOnly = formData.get('watchlistOnly') === 'on'
    return { title, maxPrice, tier, watchlistOnly }
}

async function loadGames(query = readFilters()) {
    // Ignore results from earlier requests if the user has since changed the filters.
    const current = ++generation
    appliedFilters = query
    const { title, maxPrice, tier, watchlistOnly } = query
    visibleGames = []
    render()

    if (!title && !watchlistOnly) {
        status.textContent = 'Enter a title to search the catalog, or enable Watchlist only to see all saved games.'
        return
    }

    status.textContent = 'Searching games and loading compatibility data…'
    try {
        // Both branches return games and warnings so the status handling below is shared.
        const result = watchlistOnly
            ? { games: await getWatchlist({ title, maxPrice, linuxTier: tier }), warnings: {} }
            : await searchGames({ title, maxPrice })
        if (generation !== current) return
        if (watchlistOnly) {
            visibleGames = result.games
            // Mark these results so the renderer shows the correct watchlist action.
            for (const game of visibleGames) {
                game.inWatchlist = true
            }
        } else {
            visibleGames = filterByTier(result.games, tier)
        }

        render()

        const warningMessages = Object.values(result.warnings || {})
        if (warningMessages.length) {
            status.textContent = warningMessages.join(' ')
        } else if (visibleGames.length) {
            status.textContent = `${visibleGames.length} game${visibleGames.length === 1 ? '' : 's'} found.`
        } else {
            status.textContent = 'No games found with the selected filters.'
        }
    } catch (error) {
        if (generation !== current) return
        status.textContent = error.message || 'Unable to load games. Check that the local server is running.'
    }
}
// Close the filter panel when a click occurs outside it.
document.addEventListener('click', (event) => {
    if (filterPanel.open && !filterPanel.contains(event.target)) filterPanel.open = false
})

filters.addEventListener('submit', (event) => {
    event.preventDefault()
    loadGames()
})

filters.addEventListener('reset', () => {
    setTimeout(loadGames, 0)
})

gamesGrid.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-follow-game], [data-unfollow-game]')
    if (!button || button.disabled) return

    const card = button.closest('.game-card')
    const game = JSON.parse(card.dataset.game)
    const id = String(game.steamAppID ?? '').trim()
    if (!id || pending.has(id)) return

    const isFollowing = button.hasAttribute('data-follow-game')
    const current = generation
    pending.add(id)
    render()

    let succeeded = false
    try {
        if (isFollowing) {
            await saveToWatchlist(game)
        } else {
            await removeFromWatchlist(id)
        }
        succeeded = true
    } catch (error) {
        if (generation === current) {
            status.textContent = error.message || 'Could not update your watchlist.'
        }
    } finally {
        pending.delete(id)
    }

    if (succeeded && generation !== current) {
        // The displayed results changed during the save; reload using the current filters.
        await loadGames(appliedFilters)
        return
    }

    if (succeeded) {
        const matches = item => String(item.steamAppID ?? '').trim() === id
        if (appliedFilters.watchlistOnly && !isFollowing) {
            visibleGames = visibleGames.filter(item => !matches(item))
        } else {
            for (const item of visibleGames) {
                if (matches(item)) {
                    item.inWatchlist = isFollowing
                }
            }
        }
        status.textContent = isFollowing ? 'Game added to your watchlist.' : 'Game removed from your watchlist.'
    }
    render()
})

loadGames()
