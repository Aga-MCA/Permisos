//@ts-check
/**@typedef {{id:string, level:number}}Enchantment*/
/**@typedef {string|{id:string;amount?:number;enchants?:Enchantment[]}|{id:string;amount?:number;data:number;}}ItemStackJSON*/
/**@typedef {{slot:number;item:ItemStackJSON}}Inventory*/
/**@typedef {{head?:ItemStackJSON;feet?:ItemStackJSON;legs?:ItemStackJSON;chest?:ItemStackJSON;offhand?:ItemStackJSON;inventory?:Inventory[];selectedSlot?:number;}}Kit*/
/**@type {Kit}*/
export default {
	head: 'minecraft:iron_helmet',
	chest: { id: 'minecraft:iron_chestplate', enchants:[{id:"minecraft:protection", level:3}] },
	legs: 'minecraft:iron_leggings',
	feet:  'minecraft:iron_boots',
	offhand: 'bow',
	inventory: [
		{ slot: 0, item: { id: 'minecraft:diamond_sword', enchants:[{id:"minecraft:sharpness", level:5}] } },
		{ slot: 9, item: { id: 'minecraft:arrow', amount: 64 } },
		{ slot: 27, item: { id: 'minecraft:gold_ingot', amount: 64 } },
		{ slot: 28, item: { id: 'minecraft:iron_ingot', amount: 64 } },
		{ slot: 29, item: { id: 'minecraft:coal', amount: 64 } },
	],
};
