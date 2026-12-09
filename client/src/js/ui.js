
export function createProtonBadge(tier) {
    const protonBadge = document.createElement('span')
    const normalizedTier = typeof tier === 'string' ? tier.trim().toLowerCase() : ''
    protonBadge.className = `proton-badge tier-${normalizedTier || 'no-data'}`
    protonBadge.textContent = normalizedTier
        ? normalizedTier.charAt(0).toUpperCase() + normalizedTier.slice(1)
        : 'No data'
    return protonBadge
}

function getImageUrl(game) {
    const candidate = typeof game.thumb === 'string' && game.thumb.trim()
        ? game.thumb
        : game.steamAppID
            ? `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${encodeURIComponent(game.steamAppID)}/header.jpg`
            : ''

    try {
        const imageUrl = new URL(candidate)
        return imageUrl.protocol === 'https:' ? imageUrl.href : ''
    } catch {
        return ''
    }
}

export function renderGames(games, container, { watchlistOnly = false } = {}) {
    container.replaceChildren()

    games.forEach((game) => {
        const card = document.createElement('article')
        card.className = 'game-card'
        if (game.steamAppID) card.dataset.steamAppid = game.steamAppID

        const imageUrl = getImageUrl(game)
        if (imageUrl) {
            const image = document.createElement('img')
            image.src = imageUrl
            image.alt = ''
            image.loading = 'lazy'
            card.appendChild(image)
        }

        const content = document.createElement('div')
        content.className = 'game-card-content'

        const title = document.createElement('h3')
        title.textContent = game.title || 'Untitled game'
        content.appendChild(title)

        const price = document.createElement('p')
        const amount = game.steamPrice?.amount
        price.textContent = amount == null
            ? 'Price: No data'
            : `${amount} USD`
        content.appendChild(price)

        const badgeContainer = document.createElement('div')
        badgeContainer.className = 'proton-badge-container'
        const protonLabel = document.createElement('span')
        protonLabel.className = 'proton-label'
        protonLabel.textContent = 'ProtonDB:'
        badgeContainer.appendChild(protonLabel)
        badgeContainer.appendChild(createProtonBadge(game.protonDB?.tier))
        content.appendChild(badgeContainer)

        const actionButton = document.createElement('button')
        actionButton.type = 'button'
        actionButton.textContent = watchlistOnly
            ? 'Unfollow'
            : game.inWatchlist ? 'Following' : 'Follow'

        if (watchlistOnly || game.inWatchlist) {
            actionButton.dataset.unfollowGame = ''
            if (watchlistOnly) actionButton.classList.add('button-unfollow')
        } else if (game.steamAppID && game.cheapSharkGameID) {
            actionButton.dataset.followGame = ''
        } else {
            actionButton.disabled = true
        }

        card.dataset.game = JSON.stringify(game)
        content.appendChild(actionButton)
        card.appendChild(content)
        container.appendChild(card)
    })
}
