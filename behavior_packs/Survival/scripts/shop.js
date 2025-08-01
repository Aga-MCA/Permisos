export const SHOP_ITEM = 'minecraft:stick';
/**@type {Record<string,{translate:string,icon:string,sell?:number,buy?:number,category:string}>}*/
export default {
		cobblestone: {
			translate: 'tile.cobblestone.name',
			icon: 'textures/blocks/cobblestone.png',
			sell: 0.01,
			buy: 0.03,
			category: 'Blocks',
		},
		'minecraft:diamond': {
			translate: 'item.diamond.name',
			icon: 'textures/items/diamond.png',
			sell: 0.15,
			buy: 0.3,
			category: 'Items',
		},
	}
