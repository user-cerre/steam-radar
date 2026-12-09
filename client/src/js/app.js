import { getWatchlist, removeFromWatchlist, saveToWatchlist, searchGames } from './api.js'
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

        renderGames(visibleGames, gamesGrid, { watchlistOnly })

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
    const button = event.target.closest('[data-follow-game], [data-unfollow-game]')
    if (!button) return

    const card = button.closest('.game-card')
    const game = JSON.parse(card.dataset.game)
    const isFollowing = button.hasAttribute('data-follow-game')
    const wasWatchlistView = filters.elements.watchlistOnly.checked
    button.disabled = true
    button.textContent = isFollowing ? 'Following…' : 'Unfollowing…'

    try {
        if (isFollowing) {
            await saveToWatchlist(game)
            game.inWatchlist = true
            card.dataset.game = JSON.stringify(game)
            button.removeAttribute('data-follow-game')
            button.dataset.unfollowGame = ''
            button.textContent = 'Following'
            button.disabled = false
        } else {
            await removeFromWatchlist(game.steamAppID)
            if (wasWatchlistView) {
                card.remove()
                const remaining = gamesGrid.querySelectorAll('.game-card').length
                status.textContent = remaining
                    ? `${remaining} game${remaining === 1 ? '' : 's'} in your watchlist.`
                    : 'Your watchlist is empty.'
            } else {
                game.inWatchlist = false
                card.dataset.game = JSON.stringify(game)
                button.removeAttribute('data-unfollow-game')
                button.dataset.followGame = ''
                button.textContent = 'Follow'
                button.disabled = false
            }
        }
    } catch (error) {
        button.disabled = false
        button.textContent = isFollowing
            ? 'Follow'
            : wasWatchlistView ? 'Unfollow' : 'Following'
        status.textContent = error.message || 'Could not update your watchlist.'
    }
})

main.hidden = false
loadGames()
