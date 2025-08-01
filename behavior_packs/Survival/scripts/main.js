//@ts-check
import * as mc from '@minecraft/server';
import * as mc_ui from '@minecraft/server-ui';
import SHOP_PRICE, { SHOP_ITEM } from './shop.js';
import * as kit from './kit.js';
const { world, Direction, system, ItemStack, EquipmentSlot, Player } = mc;

const PLAYER_NAMETAG = ['%n', '%m', '$%d'].join('\n');

const OPTIMIZATION_TIMES_MSGs = ['10m', '5m', '1m', '30s', '10s', '5s', '3s', '2s', '1s'];
const DELETE_ITEMS_SECONDS = 60 * 15;

const PROTECTION_COMPONENTS = {
	'aga_protection:behavior': 'minecraft:overworld', // en admin es "aga_protection:behavior_admin"
	//'aga_protection:behavior_end': 'minecraft:the_end',
	//'aga_protection:behavior_nether': 'minecraft:nether',
};
const digitReplacementMap = {
	0: '',
	1: '',
	2: '',
	3: '',
	4: '',
	5: '',
	6: '',
	7: '',
	8: '',
	9: '',
	'.': '',
};
const hitBlocks = ['tripwire', 'trip_wire', 'pressure_plate', 'button', 'target'];

const directionFunction = {
	[Direction.Up]: 'above',
	[Direction.East]: 'east',
	[Direction.West]: 'west',
	[Direction.Down]: 'below',
	[Direction.South]: 'south',
	[Direction.North]: 'north',
};

/**@type {Record<string,(block:mc.Block,steps:number)=>{location:{x:number;y:number;z:number;};typeId:string;x:number;y:number;z:number;}>}*/
const functionDirection = {
	[Direction.Up](block, steps) {
		const location = { ...block.location };
		location.y += steps;
		return { ...location, location, typeId: 'minecraft:air' };
	},
	[Direction.East](block, steps) {
		const location = { ...block.location };
		location.x += steps;
		return { ...location, location, typeId: 'minecraft:air' };
	},
	[Direction.West](block, steps) {
		const location = { ...block.location };
		location.x -= steps;
		return { ...location, location, typeId: 'minecraft:air' };
	},
	[Direction.Down](block, steps) {
		const location = { ...block.location };
		location.y -= steps;
		return { ...location, location, typeId: 'minecraft:air' };
	},
	[Direction.South](block, steps) {
		const location = { ...block.location };
		location.z -= steps;
		return { ...location, location, typeId: 'minecraft:air' };
	},
	[Direction.North](block, steps) {
		const location = { ...block.location };
		location.z += steps;
		return { ...location, location, typeId: 'minecraft:air' };
	},
};

function log(text) {
	world.sendMessage(JSON.stringify(text));
}

world.beforeEvents.itemUse.subscribe(e => {
	if (e.itemStack.typeId != SHOP_ITEM) return;
	system.run(() => shop(e.source));
});
world.beforeEvents.playerInteractWithBlock.subscribe(interactBlock);
world.beforeEvents.playerInteractWithEntity.subscribe(cancelAction);
// @ts-ignore as
world.beforeEvents.playerBreakBlock.subscribe(cancelAction);
world.beforeEvents.explosion.subscribe(
	e => (e.cancel = Boolean(e.getImpactedBlocks().find(block => inProtection({ player: e.source, block }))))
);
world.afterEvents.projectileHitBlock.subscribe(e => {
	const block = e.getBlockHit().block;
	const inP = inProtection({ player: e.source, block });
	if (!inP) return;
	for (const hitBlock of hitBlocks) if (block.typeId.includes(hitBlock)) e.projectile.kill();
});
world.afterEvents.entityDie.subscribe(e => {
	if (e.damageSource.cause == 'selfDestruct') return;
	if (e.damageSource.damagingEntity instanceof Player) {
		/**@type {Stat}*/
		let statName = 'hostileMobsKilled';
		if (e.deadEntity instanceof Player) {
			statName = 'kills';
			loadObjective(e.deadEntity, 'Muertes').addScore(1);
		}
		if (
			[
				'minecraft:bee',
				'minecraft:spider',
				'minecraft:cave_spider',
				'minecraft:goat',
				'minecraft:dolphin',
				'minecraft:enderman',
				'minecraft:polar_bear',
				'minecraft:piglin',
				'minecraft:zombie_pigman',
				'minecraft:llama',
				'minecraft:trader_llama',
				'minecraft:iron_golem',
				'minecraft:snow_golem',
				'minecraft:panda',
				'minecraft:wolf',
			].includes(e.deadEntity.typeId)
		)
			statName = 'neutralMobsKilled';
		if (
			[
				'minecraft:axolotl',
				'minecraft:villager',
				'minecraft:allay',
				'minecraft:armadillo',
				'minecraft:cod',
				'minecraft:donkey',
				'minecraft:horse',
				'minecraft:skeleton_horse',
				'minecraft:zombie_horse',
				'minecraft:squid',
				'minecraft:glow_squid',
				'minecraft:camel',
				'minecraft:pig',
				'minecraft:cow',
				'minecraft:rabbit',
				'minecraft:cat',
				'minecraft:mooshroom',
				'minecraft:mule',
				'minecraft:chicken',
				'minecraft:fox',
				'minecraft:salmon',
				'minecraft:bat',
				'minecraft:sheep',
				'minecraft:sniffer',
				'minecraft:parrot',
				'minecraft:turtle',
				'minecraft:ocelot',
				'minecraft:tropicalfish',
				'minecraft:pufferfish',
				'minecraft:frog',
				'minecraft:tadpole',
				'minecraft:wandering_trader',
				'minecraft:strider',
			].includes(e.deadEntity.typeId)
		)
			statName = 'passiveMobsKilled';

		statsUpdate(
			e.damageSource.damagingEntity,
			statName,
			(Number(e.damageSource.damagingEntity.getDynamicProperty(`stat:${statName}`)?.toString()) + 1).toString()
		);
	}
});
world.afterEvents.playerSpawn.subscribe(e => {
	if (!e.initialSpawn) return;
	const interval = system.runInterval(() => {
		// @ts-ignore
		if (!e.player || !e.player.isValid) return;
		if (e.player.getDynamicProperty('kit:with')) return;
		equipKit(e.player, kit.default);
		e.player.setDynamicProperty('kit:with', true);
		statsUpdate(e.player, 'firstTimeJoined', '');
		system.clearRun(interval);
	});
});
world.afterEvents.playerBreakBlock.subscribe(e =>
	statsUpdate(e.player, 'minedBlocks', (Number(getStat(e.player, 'minedBlocks')) + 1).toString())
);
world.afterEvents.playerPlaceBlock.subscribe(e =>
	statsUpdate(e.player, 'placedBlocks', (Number(getStat(e.player, 'placedBlocks')) + 1).toString())
);
system.afterEvents.scriptEventReceive.subscribe(e => {
	if (e.id == 'aga:protection')
		if (e.message == 'A' || e.message == 'all') world.setDynamicProperty('aga:protections');
		else
			world.setDynamicProperty(
				'aga:protections',
				JSON.stringify(getProtections().filter(p => (e.initiator ? !inArea(p.location, e.initiator?.location, p.radius) : true)))
			);
	if (e.id == 'aga:clear') world.setDynamicProperty('aga_clear:tick');
	if (e.id == 'aga:rules') {
		world.gameRules.commandBlockOutput = false;
		world.gameRules.sendCommandFeedback = false;
		world.gameRules.spawnRadius = 0;
		world.gameRules.playersSleepingPercentage = 20;
	}
	if (e.id == 'aga:kit_remove') e.initiator?.setDynamicProperty('kit:with', false);
});
system.beforeEvents.startup.subscribe(e => {
	let ticks = 0;
	system.runInterval(() => {
		const protections = getProtections();
		for (const player of world.getAllPlayers()) loadData(player, protections, ticks);
		world.setDynamicProperty('aga:protections', JSON.stringify(protections));
		ticks = (ticks + 1) % mc.TicksPerSecond;
		if (ticks != 0) return;
		/**@type {number}*/
		// @ts-ignore as type
		const secondsForDelete = world.getDynamicProperty('aga_clear:tick') || DELETE_ITEMS_SECONDS;
		world.setDynamicProperty('aga_clear:tick', secondsForDelete - 1);

		if (secondsForDelete <= DELETE_ITEMS_SECONDS) {
			let count = 0;
			for (const dimensionId of 'overworld nether the_end'.split(' '))
				count += world.getDimension(dimensionId)?.runCommand('kill @e[type=item]').successCount || 0;

			world.setDynamicProperty(
				'aga_clear:message',
				JSON.stringify({ translate: `aga.clear.message.delete${count === 1 ? '.one' : ''}`, with: [count] })
			);
			return;
		}

		const m = Math.floor(secondsForDelete / 60);
		const s = Math.floor(secondsForDelete % 60);

		const time = `${m == 0 ? '' : `${m}m`}${s == 0 ? '' : `${s}s`}`;

		if (OPTIMIZATION_TIMES_MSGs.includes(time)) return world.setDynamicProperty('aga_clear:message', getOptimizationMessage(time));

		const prev2 = getOptimizationMessage(`${m == 0 ? '' : `${m}m`}${s == 0 ? '' : `${s + 2}s`}`);
		const prev1 = getOptimizationMessage(`${m == 0 ? '' : `${m}m`}${s == 0 ? '' : `${s + 1}s`}`);
		if (prev1 || prev2) return;
		world.setDynamicProperty('aga_clear:message');
	});
	/**@param {string}time*/
	function getOptimizationMessage(time) {
		if (OPTIMIZATION_TIMES_MSGs.includes(time))
			return JSON.stringify({
				translate: 'aga.clear.message.time',
				with: {
					rawtext: [{ translate: `time.${time}` }],
				},
			});
	}
	/**@param {string}dimension@returns {mc.BlockCustomComponent}*/
	function AgaProtection(dimension) {
		return {
			beforeOnPlayerPlace(event, component) {
				/**@type {{radius:number,admin?:boolean}|null}*/
				// @ts-ignore
				const params = component.params ?? null;
				const radius = Number(params?.radius ??
					event.permutationToPlace
						.getTags()
						.find(f => f.startsWith('aga_protection_radius:'))
						?.replace('aga_protection_radius:', '') ?? 5
				);
				if (event.dimension.id != dimension) {
					event.cancel = true;
					event.player?.sendMessage(replaceMsg('aga.protections.error.dimension', event.player.name, event.block));
					return;
				}
				if (event.player) {
					const protections = getProtections();
					const this_block = {
						location: { x: event.block.x, y: event.block.y, z: event.block.z },
						owner: event.player.name,
						radius,
						dimension,
						is_admin: params?.admin || false,
					};
					const is_collision = protections.find(p => {
						if ((p.dimension || 'minecraft:overwold') != dimension) return;
						const radius = p.radius + Number(event.player?.name != p.owner);
						const in_x_a = p.location.x + radius >= this_block.location.x - this_block.radius;
						const in_x_b = p.location.x - radius <= this_block.location.x + this_block.radius;
						const in_x = in_x_a && in_x_b;

						const in_z_a = p.location.z + radius >= this_block.location.z - this_block.radius;
						const in_z_b = p.location.z - radius <= this_block.location.z + this_block.radius;
						const in_z = in_z_a && in_z_b;

						return in_x && in_z;
					});
					if (is_collision) {
						event.player.sendMessage(
							replaceMsg('aga.protections.error.collision', event.player.name, is_collision.location, is_collision.owner)
						);
						event.cancel = true;
					} else {
						protections.push(this_block);
						event.player.sendMessage(replaceMsg('aga.protections.protection.place', event.player.name, event.block, event.player.name));
					}
					world.setDynamicProperty('aga:protections', JSON.stringify(protections));
				}
			},
			onPlayerBreak(event) {
				const protections = getProtections().filter(
					p => !(p.location.x == event.block.location.x && p.location.y == event.block.location.y && p.location.z == event.block.location.z)
				);
				event.player?.sendMessage(replaceMsg('aga.protections.protection.break', event.player.name, event.block.location, event.player.name));
				world.setDynamicProperty('aga:protections', JSON.stringify(protections));
			},
			onTick(event, component) {
				/**@type {{radius:number,admin?:boolean}}*/
				// @ts-ignore
				const params = component.params ?? null;
				if (event) event.dimension.spawnParticle('minecraft:end_chest', event.block.center());
				if (!params?.admin) return;
				const protection = getProtections().find(p => p.dimension === dimension && p.location);
				if (!protection) return;
				for (const monster of event.dimension.getEntities({ families: ['monster'] }))
					if (inArea(protection.location, monster.location, protection.radius)) monster.remove();
			},
		};
	}
	for (const [key, value] of Object.entries(PROTECTION_COMPONENTS)) {
		e.blockComponentRegistry.registerCustomComponent(key, AgaProtection(value));
	}
});
/**@param {mc.Player}player@param {Stat}statName*/
function getStat(player, statName) {
	return player.getDynamicProperty(`stat:${statName}`)?.toString() ?? '0';
}
/**@typedef {"money"|"playedTime"|"minedBlocks"|"placedBlocks"|"hostileMobsKilled"|"neutralMobsKilled"|"passiveMobsKilled"|"firstTimeJoined"|"lastTimeJoined"|"kills"|"deaths"}Stat*/
/**@param {mc.Player}player@param {Stat}statName@param {string}value*/
function statsUpdate(player, statName, value) {
	const tags = player.getTags().filter(t => t.startsWith('data:'));
	const rawData = tags[0] ?? `${getMoney(player)};0;0;0;0;0;0;${new Date().toUTCString()};Now;0;${getDeaths(player)}`;
	if (tags.length) tags.forEach(t => player.removeTag(t));
	const [
		money,
		playedTime,
		minedBlocks,
		placedBlocks,
		hostileMobsKilled,
		neutralMobsKilled,
		passiveMobsKilled,
		firstTimeJoined,
		lastTimeJoined,
		kills,
		deaths,
	] = rawData.split(';'),
		stats = {
			money,
			playedTime,
			minedBlocks,
			placedBlocks,
			hostileMobsKilled,
			neutralMobsKilled,
			passiveMobsKilled,
			firstTimeJoined,
			lastTimeJoined,
			kills,
			deaths,
			toString() {
				const {
					money,
					playedTime,
					minedBlocks,
					placedBlocks,
					hostileMobsKilled,
					neutralMobsKilled,
					passiveMobsKilled,
					firstTimeJoined,
					lastTimeJoined,
					kills,
					deaths,
				} = stats;
				return [
					money,
					playedTime,
					minedBlocks,
					placedBlocks,
					hostileMobsKilled,
					neutralMobsKilled,
					passiveMobsKilled,
					firstTimeJoined,
					lastTimeJoined,
					kills,
					deaths,
				].join(';');
			},
		};
	if (value) {
		stats[statName] = value;
		player.setDynamicProperty(`stat:${statName}`, value);
	}
	player.addTag(`${stats}`);
}

/**@typedef {{is_admin:boolean,owner:string,location:Record<"x"|"y"|"z", number>,radius:number,dimension:string}}Protection */
/**@returns {Protection[]} */
function getProtections() {
	// @ts-ignore as
	return JSON.parse(world.getDynamicProperty('aga:protections') || '[]');
}
/**@param {string}name*/
function getPlayer(name) {
	return world.getAllPlayers().find(p => p.name == name);
}
/**@param {string}message@param {string}playerName@param {string}ownerName@param {?mc.Vector3}location@param {boolean}useString*/
function replaceMsg(message, playerName, location, ownerName = 'owner', useString = false) {
	const obj = {
		translate: message,
		with: [playerName || 'player', ownerName, location?.x.toString() || 'x', location?.y.toString() || 'y', location?.z.toString() || 'z'],
	};
	return useString ? JSON.stringify(obj) : obj;
}
/**@param {mc.Player}player*/
function getMoney(player) {
	// @ts-ignore as
	return (loadObjective(player, 'Dinero').getScore() / 100).toFixed(2).replace(/[0-9.]/g, digit => digitReplacementMap[digit] || digit);
}
/**@param {mc.Player}player@param {number}count*/
function addMoney(player, count) {
	statsUpdate(player, 'money', loadObjective(player, 'Dinero').addScore(count).toString());
}
/**@param {mc.Player}player*/
function getDeaths(player) {
	return (
		loadObjective(player, 'Muertes')
			.getScore()
			.toString()
			// @ts-ignore as
			.replace(/[0-9]/g, digit => digitReplacementMap[digit] || digit)
	);
}
/**@param {mc.Player}player@param {string}message*/
function replaceInfo(message, player) {
	return message.replaceAll('%n', player.name).replaceAll('%m', getDeaths(player)).replaceAll('%d', getMoney(player));
}
/**@param {mc.Vector3} l1@param {mc.Vector3} l2@param {number} radius*/
function inArea(l1, l2, radius) {
	const is_x = l1.x - radius <= l2.x && l2.x <= l1.x + radius;
	const is_z = l1.z - radius <= l2.z && l2.z <= l1.z + radius;
	return is_x && is_z;
}
/**@param {mc.Player}player@param {Protection[]}protections@return {string|undefined}*/
function protectionMessage(player, protections) {
	let run = player.getDynamicProperty('aga_protection:interval');
	const name = player.name;
	if (typeof run != 'number' && player.getDynamicProperty('aga_protection:message'))
		player.setDynamicProperty(
			'aga_protection:interval',
			system.runTimeout(() => getPlayer(name)?.setDynamicProperty('aga_protection:message'), 3 * 20)
		);
	const protection = protections.find(
		p =>
			p.dimension == player.dimension.id &&
			// @ts-ignore !
			inArea(p.location, player.location, p.radius)
	);
	/**@type {string}*/
	// @ts-ignore as
	const oldProtectionOwner = player.getDynamicProperty('aga_protection:in_owner');
	/**@type {boolean}*/
	// @ts-ignore as
	const oldProtectionIsAdmin = player.getDynamicProperty('aga_protection:is_admin');
	if (protection && oldProtectionOwner != protection.owner) {
		player.setDynamicProperty('aga_protection:in_owner', protection.owner);
		player.setDynamicProperty('aga_protection:is_admin', protection.is_admin ?? false);
		/**@type {string}*/
		// @ts-ignore as
		const msg = replaceMsg(
			`aga.protections.message.protection.in${protection.is_admin ? '.admin' : protection.owner == player.name ? '.you' : ''}`,
			player.name,
			null,
			protection.owner,
			true
		);
		player.setDynamicProperty('aga_protection:message', msg);
		run = system.runTimeout(() => {
			const player = getPlayer(name);
			const g = player?.getDynamicProperty('aga_protection:message');
			if (msg == g) player?.setDynamicProperty('aga_protection:message');
		}, 3 * 20);
	} else if (!protection && oldProtectionOwner) {
		player.setDynamicProperty('aga_protection:in_owner');
		player.setDynamicProperty('aga_protection:is_admin');
		/**@type {string}*/
		// @ts-ignore as
		const msg = replaceMsg(
			`aga.protections.message.protection.out${oldProtectionIsAdmin ? '.admin' : oldProtectionOwner == player.name ? '.you' : ''}`,
			player.name,
			null,
			oldProtectionOwner,
			true
		);
		player.setDynamicProperty('aga_protection:message', msg);
		run = system.runTimeout(() => {
			const player = getPlayer(name);
			const g = player?.getDynamicProperty('aga_protection:message');
			if (msg == g) player?.setDynamicProperty('aga_protection:message');
		}, 3 * 20);
	}
	player.setDynamicProperty('aga_protection:interval', run);
	// @ts-ignore as
	return player.getDynamicProperty('aga_protection:message');
}
/**@param {mc.Vector3}l1@param {mc.Vector3}l2@param {number}r*/
function inRadius(l1, l2, r) {
	return Math.sqrt(Math.pow(l1.x - l2.x, 2) + Math.pow(l1.y - l2.y, 2) + Math.pow(l1.z - l2.z, 2)) <= r;
}
/**@param {mc.Block}block*/
function getLocationBlock(block) {
	if (!block) return;
	else if (block.location) return block.location;
	else
		return {
			x: block.x ?? Infinity,
			y: block.y ?? Infinity,
			z: block.z ?? Infinity,
		};
}
/**@param {{player?:mc.Player|mc.Entity, block:mc.Block}|{player?:mc.Player|mc.Entity, target:mc.Entity}}e */
function inProtection(e) {
	return !!getProtections().find(p => {
		// @ts-ignore as
		if (p.owner == e.player?.name) return false;
		const pDimension = p.dimension || 'minecraft:overwold';
		// @ts-ignore or
		const eDimension = (e.block || e.target)?.dimension.id || 'minecraft:overwold';
		if (pDimension != eDimension) return false;
		// @ts-ignore or
		return inArea(p.location, getLocationBlock(e.block || e.target), p.radius);
	});
}
/**@param {mc.PlayerInteractWithBlockBeforeEvent|mc.PlayerInteractWithEntityBeforeEvent}e */
function cancelAction(e) {
	e.cancel = inProtection(e);
}
/**@param {mc.PlayerInteractWithBlockBeforeEvent}e */
function interactBlock(e) {
	let { block, player } = e;
	if (e.itemStack?.typeId && mc.BlockTypes.get(e.itemStack.typeId) && !(block.typeId.includes('door') || block.typeId.includes('_gate')))
		// @ts-ignore as
		block = block[directionFunction[e.blockFace]](1) || functionDirection[e.blockFace](block, 1);
	e.cancel = inProtection({ player, block });
	if ((block.typeId.includes('door') || block.typeId.includes('_gate')) && inRadius(block.location, player.location, 2.5) && e.cancel) {
		const rotation = player.getRotation();
		const rads = rotation.y * (Math.PI / 180);
		const x = -Math.cos(rads);
		const z = Math.sin(rads);
		// @ts-ignore
		system.run(() => player.applyKnockback(z, x, 1.5, 0));
	}
}
/**@param {mc.Player}player@param {string}name*/
function loadObjective(player, name) {
	if (!world.scoreboard.getObjective(name)) world.scoreboard.addObjective(name);
	/**@type {mc.ScoreboardObjective}*/
	// @ts-ignore !
	const objective = world.scoreboard.getObjective(name);
	if (!objective.hasParticipant(player)) objective.setScore(player, 0);
	return {
		getScore() {
			return objective.getScore(player) || 0;
		},
		/**@param {number}value*/
		setScore(value) {
			return objective.setScore(player, value);
		},
		/**@param {number}value*/
		addScore(value) {
			return objective.addScore(player, value);
		},
	};
}
/**
 * @param {mc.Player} player
 * @param {Protection[]} prs
 * @param {number} ticks
 */
function loadData(player, prs, ticks) {
	if (ticks === 0) {
		statsUpdate(player, 'playedTime', (BigInt(getStat(player, 'playedTime')) + 1n).toString());
		statsUpdate(player, 'lastTimeJoined', new Date().toDateString());
	}
	player.nameTag = replaceInfo(PLAYER_NAMETAG, player);
	/**@type {string}*/
	//@ts-ignore as
	const raw_clear_message = world.getDynamicProperty('aga_clear:message');
	const raw_protection_message = protectionMessage(player, prs);
	player.onScreenDisplay.setActionBar({
		rawtext: [
			{
				translate: 'aga.actionbar.line',
				with: {
					rawtext: [{ text: getDeaths(player) }, { text: getMoney(player) }],
				},
			},
			...(raw_clear_message ? [{ text: '\n' }, JSON.parse(raw_clear_message)] : []),
			...(raw_protection_message ? [{ text: '\n' }, JSON.parse(raw_protection_message)] : []),
		],
	});
}
/**@typedef {{translate:string,icon:string,sell?:number,buy?:number,category:string}}Item*/
/**@param {mc.Player}player*/
async function shop(player) {
	const shop = new mc_ui.ActionFormData()
		.title({ rawtext: [{ translate: 'aga.store.title' }] })
		.body({ rawtext: [{ translate: 'aga.store.balance', with: [getMoney(player)] }] })
		.button({ rawtext: [{ translate: 'aga.store.buy' }] })
		.button({ rawtext: [{ translate: 'aga.store.sell' }] });
	const value = await shop.show(player);
	if (value.canceled) return;
	if (value.selection == 0) buyShop(player, null);
	if (value.selection == 1) sellShop(player, null);
}

/**@param {mc.Player}player@param {string}itemName@param {Item}item*/
async function buyItem(player, itemName, item) {
	const obj = loadObjective(player, 'Dinero');
	const money = obj.getScore();
	// @ts-ignore as
	const cost = Math.round(item.buy * 100);
	const max_count = Math.floor(money / cost);
	if (max_count <= 0) return;
	const response = await new mc_ui.ModalFormData()
		.title({ rawtext: [{ translate: 'aga.store.buy' }, { text: ' ' }, { translate: item.translate }] })
		// @ts-ignore
		.slider({ rawtext: [{ translate: 'aga.store.slider.buy' }] }, 0, max_count, 1, 1)
		.show(player);
	if (response.canceled)
		return cancelShop(
			player,
			{ rawtext: [{ translate: 'aga.store.cancel.buy' }, { text: ' ' }, { translate: item.translate }] },
			() => buyItem(player, itemName, item),
			() => buyShop(player, null)
		);
	/**@type {number}*/
	// @ts-ignore as
	const count = response.formValues[0];
	if (count == 0) return;
	const final_cost = cost * count;
	for (let i = count; i > 0; i -= 64) {
		const item = new ItemStack(itemName.includes(':') ? itemName : 'minecraft:' + itemName, i < 64 ? i : 64);
		if (player.getComponent('inventory')?.container?.emptySlotsCount) player.getComponent('inventory')?.container?.addItem(item);
		else player.dimension.spawnItem(item, player.location);
	}
	obj.removeScore(final_cost);
	buyShop(player, {
		rawtext: [{ translate: 'aga.store.buy.successful', with: { rawtext: [{ translate: item.translate }, { text: `${count}` }] } }],
	});
}
/**@param {mc.Player}player@param {string}category@param {string|mc.RawText}message@param {Record<string,Item>}items*/
async function buyCategory(player, message, category, items) {
	const money = loadObjective(player, 'Dinero').getScore();
	const list = new mc_ui.ActionFormData()
		.title(`Productos de ${category}`)
		.body({ rawtext: [{ translate: 'aga.store.balance', with: [getMoney(player)] }] })
		.button({ rawtext: [{ text: '§4<- §r' }, { translate: 'hudScreen.tooltip.basic.back' }] });
	if (message) list.body(message);
	const keys = Object.keys(items);
	for (const key of keys) {
		const item = items[key];
		list.button(
			{
				rawtext: [
					// @ts-ignore !
					{ text: money >= item.buy * 100 ? '§a' : '§c' },
					{ translate: item.translate },
					// @ts-ignore !
					{ text: `${money >= item.buy * 100 ? '§a' : '§c'} $${item.buy}` },
				],
			},
			item.icon
		);
	}
	const r = await list.show(player);
	if (r.canceled) return;
	if (r.selection == 0) return buyShop(player, null);
	// @ts-ignore !
	const itemName = keys[r.selection - 1];
	const item = items[itemName];
	// @ts-ignore !
	if (money < item.buy * 100)
		buyCategory(
			player,
			{ rawtext: [{ translate: 'aga.store.money.no', with: { rawtext: [{ translate: item.translate }] } }] },
			category,
			items
		);
	else buyItem(player, itemName, item);
}
/**@param {mc.Player}player@param {?mc.RawMessage|string}message*/
async function buyShop(player, message) {
	const list = new mc_ui.ActionFormData()
		.title('Categorias de producto')
		.body({ rawtext: [{ translate: 'aga.store.balance', with: [getMoney(player)] }] })
		.button({ rawtext: [{ text: '§4<- §r' }, { translate: 'hudScreen.tooltip.basic.back' }] });
	if (message) list.body(message);
	const keys = Object.keys(SHOP_PRICE);
	/**
	 * @type {any[]}
	 */
	const categoriesName = [];
	const categories = {};
	for (const key of keys) {
		const item = SHOP_PRICE[key];
		if (!item.buy) continue;
		const category = item.category || '???';
		if (!categoriesName.includes(category)) {
			categoriesName.push(category);
			list.button(category);
		}
		// @ts-ignore !
		categories[category] ||= {};
		// @ts-ignore !
		categories[category][key] = item;
	}
	const r = await list.show(player);
	if (r.canceled) return;
	if (r.selection == 0) return shop(player);
	// @ts-ignore !
	const category = categoriesName[r.selection - 1];
	// @ts-ignore !
	buyCategory(player, '', category, categories[category]);
}
/**@param {mc.Player}player@param {string}itemName@returns {number}*/
function searchInPlayer(player, itemName) {
	let counts = 0;
	/**@type {mc.EntityInventoryComponent}*/
	// @ts-ignore as
	const inventory = player.getComponent('inventory');
	for (let i = 0; i < inventory.inventorySize; i++) {
		const item = inventory.container?.getItem(i);
		if (item?.typeId == itemName) counts += item.amount;
	}
	return counts;
}
/**@param {mc.Player}player@param {string}itemName@param {number}amount@returns {number}*/
function removeInPlayer(player, itemName, amount) {
	let counts = amount;
	/**@type {mc.EntityInventoryComponent}*/
	// @ts-ignore as
	const inventory = player.getComponent('inventory');
	for (let i = 0; i < inventory.inventorySize; i++) {
		const item = inventory.container?.getItem(i);
		if (item?.typeId == itemName) {
			counts -= item.amount;
			inventory.container?.setItem(i, counts < 0 ? new ItemStack(item.type, -counts) : undefined);
			if (counts < 0) counts = 0;
		}
	}
	return amount - counts;
}
/**@param {mc.Player} player@param {mc.RawMessage | string} message@param {()=> void} cb@param {()=> void} cb2@returns {Promise<void>}*/
async function cancelShop(player, message, cb, cb2) {
	const response = await new mc_ui.MessageFormData()
		.body(message)
		.button1({ rawtext: [{ translate: 'gui.continue' }] })
		.button2({ rawtext: [{ translate: 'gui.cancel' }] })
		.show(player);
	if (response.canceled) return;
	if (response.selection == 0) cb();
	if (response.selection == 1) cb2();
}
/**@param {mc.Player}player@param {string}itemName@param {Item}item*/
async function sellItem(player, itemName, item) {
	const response = await new mc_ui.ModalFormData()
		.title({ rawtext: [{ translate: 'aga.store.sell', with: { rawtext: [{ translate: item.translate }] } }] })
		// @ts-ignore
		.slider({ rawtext: [{ translate: 'aga.store.slider.sell' }] }, 1, searchInPlayer(player, itemName), 1, 1)
		.show(player);
	if (response.canceled)
		return cancelShop(
			player,
			{ rawtext: [{ translate: 'aga.store.buy.cancel', with: { rawtext: [{ translate: item.translate }] } }] },
			() => sellItem(player, itemName, item),
			() => sellShop(player, null)
		);
	/**@type {number}*/
	// @ts-ignore as
	const count = response.formValues[0];
	if (count == 0) return;
	const stock = removeInPlayer(player, itemName, count);
	if (stock == 0) return;
	// @ts-ignore !
	addMoney(player, count * Math.floor(item.sell * 100));
	sellShop(player, {
		rawtext: [{ translate: 'aga.store.sell.successful', with: { rawtext: [{ translate: item.translate }, { text: `${count}` }] } }],
	});
}
/**@param {mc.Player}player@param {?mc.RawMessage|string}message*/
async function sellShop(player, message) {
	const list = new mc_ui.ActionFormData()
		.title('Productos a vender')
		.button({ rawtext: [{ text: '§4<- §r' }, { translate: 'hudScreen.tooltip.basic.back' }] });
	if (message) list.body(message);
	const itemNames = [];
	let products = 0;
	for (const itemName of Object.keys(SHOP_PRICE)) {
		if (!SHOP_PRICE[itemName].sell || !searchInPlayer(player, itemName.includes(':') ? itemName : 'minecraft:' + itemName)) continue;
		itemNames.push(itemName);
		products++;
		const item = SHOP_PRICE[itemName];
		list.button({ rawtext: [{ translate: item.translate }, { text: ` $${item.sell}` }] }, item.icon);
	}
	if (products == 0 && !message) list.body({ rawtext: [{ translate: 'aga.store.items.empty' }] });
	const r = await list.show(player);
	if (r.canceled) return;
	if (r.selection == 0) return shop(player);
	// @ts-ignore !
	const itemName = itemNames[r.selection - 1];
	const item = SHOP_PRICE[itemName];
	sellItem(player, itemName.includes(':') ? itemName : 'minecraft:' + itemName, item);
}

/**@param {kit.ItemStackJSON|undefined}item*/
function itemToStack(item) {
	// @ts-ignore
	if (typeof item == 'object') return item.item == undefined || item.amount == 0 ? undefined : new ItemStack(item.item, item.amount);
	return item == undefined ? undefined : new ItemStack(item);
}

/**@param {mc.EntityEquippableComponent}equippable@param {mc.EquipmentSlot}slot@param {mc.ItemStack|undefined}stack*/
function setSlot(equippable, slot, stack) {
	equippable.setEquipment(slot, stack);
}
/**@param {mc.Player} player@param {kit.Kit} kit */
export function equipKit(player, kit) {
	system.run(() => {
		player.selectedSlotIndex = kit.selectedSlot ?? player.selectedSlotIndex;
		const equippable = player.getComponent('equippable');
		if (equippable) {
			setSlot(equippable, EquipmentSlot.Head, itemToStack(kit.head));
			setSlot(equippable, EquipmentSlot.Chest, itemToStack(kit.chest));
			setSlot(equippable, EquipmentSlot.Legs, itemToStack(kit.legs));
			setSlot(equippable, EquipmentSlot.Feet, itemToStack(kit.feet));
			setSlot(equippable, EquipmentSlot.Offhand, itemToStack(kit.offhand));
		}

		const inventory = player.getComponent('inventory');
		if (!inventory) return;
		inventory.container?.clearAll();
		if (!kit.inventory) return;
		for (const item of kit.inventory) {
			// @ts-ignore type
			if (typeof item.item == 'string') inventory.container?.setItem(item.slot, itemToStack(item));
			if (typeof item.item == 'object')
				player.runCommand(
					`replaceitem entity @s slot.${item.slot < 9 ? `hotbar ${item.slot}` : `inventory ${item.slot - 9}`} destroy ${item.item.id} ${
					// @ts-ignore
					item.amount
					// @ts-ignore
					} ${item.item.data}`
				);
		}
	});
}
