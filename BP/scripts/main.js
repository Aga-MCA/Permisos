import * as mc from '@minecraft/server';
const { world, Direction } = mc;

const error_collision = '§aLa proteccion coliciona con otra';

const directionFunction = {
	[Direction.Up]: 'above',
	[Direction.East]: 'east',
	[Direction.West]: 'west',
	[Direction.Down]: 'below',
	[Direction.South]: 'south',
	[Direction.North]: 'north',
};

/**@returns {{owner:string,location:Record<"x"|"y"|"z", number>, radius:number}[]}*/
function getProtections() {
	return JSON.parse(world.getDynamicProperty('aga:protections') || '[]');
}

world.beforeEvents.worldInitialize.subscribe(e => {
	e.blockComponentRegistry.registerCustomComponent('aga_protection:diamond', {
		beforeOnPlayerPlace(arg) {
			if (arg.player) {
				const protections = getProtections();
				const this_block = {
					location: { x: arg.block.x, y: arg.block.y, z: arg.block.z },
					owner: arg.player.name,
					radius: 5,
				};
				const is_collision = getProtections().find(p => {
					const in_x_a = p.location.x + p.radius >= this_block.location.x - this_block.radius;
					const in_x_b = p.location.x - p.radius <= this_block.location.x + this_block.radius;
					const in_x = in_x_a && in_x_b;

					const in_z_a = p.location.z + p.radius >= this_block.location.z - this_block.radius;
					const in_z_b = p.location.z - p.radius <= this_block.location.z + this_block.radius;
					const in_z = in_z_a && in_z_b;

					return in_x && in_z;
				});
				if (is_collision) {
					arg.player.sendMessage(error_collision);
					arg.cancel = true;
				} else protections.push(this_block);

				world.setDynamicProperty('aga:protections', JSON.stringify(protections));
			}
		},
		onPlayerDestroy(arg) {
			const protections = getProtections().filter(
				p => !(p.location.x == arg.block.location.x && p.location.y == arg.block.location.y && p.location.z == arg.block.location.z)
			);
			world.setDynamicProperty('aga:protections', JSON.stringify(protections));
		},
	});
});

/**@param {{player?:mc.Player|mc.Entity, block:mc.Block}}e */
function inProtection(e) {
	return !!getProtections().find(p => {
		if (p.owner == e.player?.name) return false;
		const is_x = p.location.x - p.radius <= e.block.x && e.block.x <= p.location.x + p.radius;
		const is_z = p.location.z - p.radius <= e.block.z && e.block.z <= p.location.z + p.radius;
		return is_x && is_z;
	});
}

/**@param {mc.PlayerInteractWithBlockBeforeEvent}e */
function cancelAction(e) {
	e.cancel = inProtection(e);
}
/**@param {mc.PlayerInteractWithBlockBeforeEvent}e */
function interactBlock(e) {
	let block = e.block;
	if (e.itemStack?.typeId && mc.BlockTypes.get(e.itemStack.typeId)) block = e.block[directionFunction[e.blockFace]](1);
	e.cancel = inProtection({ player: e.player, block });
}

world.beforeEvents.playerInteractWithBlock.subscribe(interactBlock);
world.beforeEvents.playerBreakBlock.subscribe(cancelAction);
world.beforeEvents.explosion.subscribe(
	e => (e.cancel = Boolean(e.getImpactedBlocks().find(block => inProtection({ player: e.source, block }))))
);
