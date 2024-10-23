import * as mc from '@minecraft/server';
/**@type {import('@minecraft/server-beta').World}*/
const world = mc.world;

/**@returns {{owner:string,location:Record<"x"|"y"|"z", number>, radius:number}[]}*/
function getProtections() {
	return JSON.parse(world.getDynamicProperty('aga:protections') || '[]');
}

world.beforeEvents.worldInitialize.subscribe(e => {
	e.blockComponentRegistry.registerCustomComponent('aga_protection:animate', {
		onTick(e) {
			const state = e.block.permutation.getState('frame:animation');
			if (state == 5) e.block.setPermutation(e.block.permutation.withState('frame:animation', 1));
			else e.block.setPermutation(e.block.permutation.withState('frame:animation', state + 1));
		},
	});
	e.blockComponentRegistry.registerCustomComponent('aga_protection:diamond', {
		beforeOnPlayerPlace(arg) {
			if (arg.player) {
				arg.block.setPermutation(arg.permutationToPlace.withState('is:active', true));
				const protections = getProtections();
				protections.push({
					location: { x: arg.block.x, y: arg.block.y, z: arg.block.z },
					owner: arg.player.name,
					radius: 5,
				});
				world.setDynamicProperty('aga:protections', JSON.stringify(protections));
			}
		},
		onPlace(arg) {
			const protection = getProtections().find(
				p => p.location.x == arg.block.location.x && p.location.y == arg.block.location.y && p.location.z == arg.block.location.z
			);
			arg.block.setPermutation(arg.block.permutation.withState('is:active', Boolean(protection)).withState('frame:animation', 1));
		},
		onPlayerDestroy(arg) {
			const protections = getProtections().filter(
				p => !(p.location.x == arg.block.location.x && p.location.y == arg.block.location.y && p.location.z == arg.block.location.z)
			);
			world.setDynamicProperty('aga:protections', JSON.stringify(protections));
		},
	});
});

function getProtection(location){
	return getProtections().find(p => {
		const is_x = (p.location.x - p.radius) <= location.x && location.x <= (p.location.x + p.radius);
		const is_z = (p.location.z - p.radius) <= location.z && location.z <= (p.location.z + p.radius);
		return is_x && is_z;
	});
}

function cancelAction(e) {
	if(e.player.isOp())return;
	e.cancel = !!getProtections().find(p => {
		if (p.owner == e.player.name) return false;
		const is_x = (p.location.x - p.radius) <= e.block.x && e.block.x <= (p.location.x + p.radius);
		const is_z = (p.location.z - p.radius) <= e.block.z && e.block.z <= (p.location.z + p.radius);
		return is_x && is_z;
	});
}

world.beforeEvents.playerInteractWithBlock.subscribe(cancelAction);
world.beforeEvents.playerPlaceBlock.subscribe(cancelAction);
world.beforeEvents.playerBreakBlock.subscribe(cancelAction);
world.beforeEvents.chatSend.subscribe(e => {
	if(!e.message.startsWith('\\ps'))return;
	if (e.message.startsWith('\\ps getownername'))
	 e.sender.sendMessage(getProtection(e.sender.location)?.owner || "ninguna proteccion detectada")
	e.cancel = true;
});
