
export function createProtonBadge(tier) {
    var protonBadge = document.createElement("span")
    protonBadge.className = `proton-badge tier-${tier ? tier.toLowerCase() : 'pending'}`
    var newTier = document.createTextNode(tier || 'Pending')
    protonBadge.appendChild(newTier)
    return protonBadge
}

export function renderGames(games, container) {
    container.innerHTML = ''

    games.forEach(game => {
        var gameTarget = document.createElement("article")
        gameTarget.className = "game-card"
        gameTarget.dataset.dealId = game.dealID
        gameTarget.dataset.steamAppid = game.steamAppID || ''
        gameTarget.innerHTML = `
            <img src="${game.thumb}" alt="${game.title}">
            <h3>${game.title}</h3>
            <p>Original Price: $${game.normalPrice}</p>
            <p>Reduced: $${game.salePrice}</p>         
            <div class="proton-badge-container"></div>`

        var badgeContainer = gameTarget.querySelector(".proton-badge-container")
        var initialBadge = createProtonBadge("Pending")
        badgeContainer.appendChild(initialBadge)
        container.appendChild(gameTarget)
    })
}