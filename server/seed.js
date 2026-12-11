const { MongoClient, Decimal128 } = require("mongodb")

const MONGODB_URI = process.env.MONGODB_URI || process.env.MONGO_URI

const games = [
	{
		steamAppID: "1145360",
		cheapSharkGameID: "hades-demo",
		title: "Hades",
		steamPrice: {
			amount: Decimal128.fromString("12.49"),
			currency: "USD",
			checkedAt: new Date(),
		},
		protonDB: { tier: "platinum", total: 1850, checkedAt: new Date() },
	},
	{
		steamAppID: "504230",
		cheapSharkGameID: "celeste-demo",
		title: "Celeste",
		steamPrice: {
			amount: Decimal128.fromString("9.99"),
			currency: "USD",
			checkedAt: new Date(),
		},
		protonDB: null,
	},
	{
		steamAppID: "367520",
		cheapSharkGameID: "hollow-knight-demo",
		title: "Hollow Knight",
		steamPrice: null,
		protonDB: { tier: "platinum", total: 9200, checkedAt: new Date() },
	},
	{
		steamAppID: "413150",
		cheapSharkGameID: "stardew-valley-demo",
		title: "Stardew Valley",
		steamPrice: {
			amount: Decimal128.fromString("14.99"),
			currency: "USD",
			checkedAt: new Date(),
		},
		protonDB: { tier: "platinum", total: 12000, checkedAt: new Date() },
	},
	]

async function seed() {
	if (!MONGODB_URI) {
		throw new Error("Define MONGODB_URI (or MONGO_URI) to connect to MongoDB.")
	}

	const client = new MongoClient(MONGODB_URI)
	try {
		await client.connect()
		const collection = client.db("steam-radar").collection("watchlist")
		await collection.createIndex({ steamAppID: 1 }, { unique: true })

		const now = new Date()
		const operations = games.map((game) => {
			const { steamAppID, ...fields } = game
			return {
				updateOne: {
					filter: { steamAppID },
					update: {
						$set: { ...fields, updatedAt: now },
						$setOnInsert: { steamAppID, addedAt: now },
					},
					upsert: true,
				},
			}
		})

		await collection.bulkWrite(operations)
		console.log(`Seed complete: ${games.length} games in steam-radar.watchlist.`)
	} finally {
		await client.close()
	}
}

seed().catch((error) => {
	console.error("Error running the seed:", error)
	process.exitCode = 1
})
