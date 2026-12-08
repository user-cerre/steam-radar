
export function createProtonBadge(tier) {
    const protonBadge = document.createElement('span')
    const normalizedTier = typeof tier === 'string' ? tier.trim().toLowerCase() : ''
    protonBadge.className = `proton-badge tier-${normalizedTier || 'no-data'}`
    protonBadge.textContent = normalizedTier || 'No data'
    return protonBadge
}

export function renderGames(games, container) {
    container.replaceChildren()

    games.forEach((game) => {
        const card = document.createElement('article')
        card.className = 'game-card'
        if (game.steamAppID) card.dataset.steamAppid = game.steamAppID

        if (typeof game.thumb === 'string') {
            try {
                const imageUrl = new URL(game.thumb)
                if (imageUrl.protocol === 'https:') {
                    const image = document.createElement('img')
                    image.src = imageUrl.href
                    image.alt = ''
                    card.appendChild(image)
                }
            } catch {
                // Ignore invalid catalog image URLs.
            }
        }

        const title = document.createElement('h3')
        title.textContent = game.title || 'Untitled game'
        card.appendChild(title)

        const price = document.createElement('p')
        const amount = game.steamPrice?.amount
        price.textContent = amount == null
            ? 'CheapShark price (USD): No data'
            : `CheapShark price (USD): $${amount}`
        card.appendChild(price)

        const badgeContainer = document.createElement('div')
        badgeContainer.className = 'proton-badge-container'
        badgeContainer.appendChild(createProtonBadge(game.protonDB?.tier))
        card.appendChild(badgeContainer)

        const saveButton = document.createElement('button')
        saveButton.type = 'button'
        saveButton.textContent = game.inWatchlist ? 'In watchlist' : 'Add to watchlist'
        if (!game.steamAppID || !game.cheapSharkGameID || game.inWatchlist) {
            saveButton.disabled = true
        } else {
            saveButton.dataset.saveGame = ''
            card.dataset.game = JSON.stringify(game)
        }
        card.appendChild(saveButton)
        container.appendChild(card)
    })
}