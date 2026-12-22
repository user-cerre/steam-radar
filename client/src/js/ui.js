
export function createProtonBadge(tier) {
    const protonBadge = document.createElement('span')
    const normalizedTier = typeof tier === 'string' ? tier.trim().toLowerCase() : ''
    protonBadge.className = `proton-badge tier-${normalizedTier || 'no-data'}`
    protonBadge.textContent = normalizedTier
        ? normalizedTier.charAt(0).toUpperCase() + normalizedTier.slice(1)
        : 'No data'
    return protonBadge
}

// Accept only HTTPS thumbnails so game cards never load insecure image URLs.
function getThumbnail(thumb) {
    try {
        const imageUrl = new URL(thumb)
        return imageUrl.protocol === 'https:' ? imageUrl.href : ''
    } catch {
        return ''
    }
}

// Build each game card, including safe Steam links and image fallbacks when available.
export function renderGames(games, container, { watchlistOnly = false, pending } = {}) {
    container.replaceChildren()

    games.forEach((game) => {
        const card = document.createElement('article')
        card.className = 'game-card'

        const id = String(game.steamAppID ?? '').trim()
        const thumbnail = getThumbnail(game.thumb)
        const cover = /^\d+$/.test(id)
            ? `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${id}/header.jpg`
            : ''
        if (thumbnail || cover) {
            const image = document.createElement('img')
            image.alt = cover ? `View ${game.title || 'game'} on Steam` : ''
            image.loading = 'lazy'
            image.addEventListener('error', () => {
                if (cover && image.src !== cover) image.src = cover
                else (image.closest('a') || image).remove()
            })
            image.src = thumbnail || cover
            if (cover) {
                const link = document.createElement('a')
                link.href = `https://store.steampowered.com/app/${id}/`
                link.target = '_blank'
                link.rel = 'noopener noreferrer'
                link.appendChild(image)
                card.appendChild(link)
            } else {
                card.appendChild(image)
            }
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

        if (!id) {
            actionButton.disabled = true
        } else if (watchlistOnly || game.inWatchlist) {
            actionButton.dataset.unfollowGame = ''
            if (watchlistOnly) actionButton.classList.add('button-unfollow')
        } else if (game.steamAppID && game.cheapSharkGameID) {
            actionButton.dataset.followGame = ''
        } else {
            actionButton.disabled = true
        }
        if (pending?.has(id)) {
            actionButton.disabled = true
            actionButton.textContent = game.inWatchlist || watchlistOnly ? 'Unfollowing…' : 'Saving…'
        }

        card.dataset.game = JSON.stringify(game)
        content.appendChild(actionButton)
        card.appendChild(content)
        container.appendChild(card)
    })
}
