export const Base64 = {
	chars: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/',
	/**@param {Uint8Array}uint8@returns {string}*/
	binToString(uint8) {
		let binary = '';
		for (const byte of uint8) {
			binary += byte.toString(2).padStart(8, '0');
		}

		let result = '';
		for (let i = 0; i < binary.length; i += 6) {
			const segment = binary.slice(i, i + 6).padEnd(6, '0');
			result += Base64.chars[parseInt(segment, 2)];
		}
		return result;
	},
	/**@param {string}base64@returns {Uint8Array}*/
	stringToBin(base64) {
		let binary = '';
		for (const char of base64) {
			const index = Base64.chars.indexOf(char);
			if (index === -1) continue;
			binary += index.toString(2).padStart(6, '0');
		}

		const result = [];
		for (let i = 0; i < binary.length; i += 8) {
			const byte = binary.slice(i, i + 8);
			if (byte.length === 8) result.push(parseInt(byte, 2));
		}

		return Uint8Array.from(result);
	},
};
export const AgaRef = {
	/**@param {string}chars@returns {string}*/
	compress(chars) {
		const compressed = [];
		let reader = '';
		let index = 0;

		while (true) {
			const char = chars[index];
			index++;
			if (!char) break;
			let segment = char;
			let ref = 0;
			if (reader.indexOf(char) >= 0)
				while (true) {
					const char = chars[index];
					if (!char) {
						ref = reader.indexOf(segment) + 1;
						break;
					}
					const newSegment = segment + char;
					if (!reader.includes(newSegment)) {
						ref = reader.indexOf(segment) + 1;
						break;
					}
					segment = newSegment;
					index++;
				}
			reader += segment;
			compressed.push(`${ref};${ref ? segment.length : segment}`);
		}

		return compressed.join(';'); // Convertimos el array en una cadena al final.
	},
	/**@param {string}compressed@returns {string}*/
	uncompress(compressed) {
		let result = '';
		const parts = compressed
			.replaceAll(';;', ';')
			.split(';')
			.map(p => p || ';');
		let i = 0;

		while (i < parts.length) {
			const index = parseInt(parts[i]) - 1;
			const data = parts[i + 1];
			result += index === -1 ? data : result.slice(index, index + parseInt(data));
			i += 2;
		}
		return result;
	},
};
export const AgaBin = {
	/**@param {string}code@returns {string}*/
	compress(code) {
		const freq = {};
		for (const char of code) freq[char] = (freq[char] || 0) + 1;

		const sorted = Object.entries(freq).sort((a, b) => b[1] - a[1]);
		const codes = Object.fromEntries(sorted.map(([char], i) => [char, '0'.repeat(i) + '1']));

		let header = `${sorted.length.toString(2).padStart(8, '0')}`;
		sorted.forEach(([char]) => {
			header += char.charCodeAt(0).toString(2).padStart(8, '0');
		});

		let body = '';
		for (const char of code) {
			body += codes[char];
		}

		return header + body;
	},
	/**@param {string}bin@returns {string}*/
	uncompress(bin) {
		let index = 0;
		function readBits(bits) {
			const value = parseInt(bin.slice(index, index + bits), 2);
			index += bits;
			return value;
		}

		const n = readBits(8);
		const chars = Array.from({ length: n }, () => String.fromCharCode(readBits(8)));

		const codes = new Map();
		chars.forEach((char, i) => {
			codes.set('0'.repeat(i) + '1', char);
		});

		let result = '';
		let buffer = '';

		// Procesamiento de los bits de manera incremental
		while (index < bin.length) {
			buffer += bin[index++];
			if (codes.has(buffer)) {
				result += codes.get(buffer);
				buffer = ''; // Limpiar el buffer una vez se haya encontrado el código
			}
		}

		return result;
	},
};

/**
 * @param {string}text@returns {Uint8Array}
 * Comprime un texto y retorna el binario comprimido*/
export function compress(text) {
	const ref = AgaBin.compress(AgaRef.compress(text)); // compresion con referencia
	const noRef = AgaBin.compress(text); // compresion sin referencia

	const useRef = ref.length < noRef.length; // comprueba si la compresion con referencia es la mas optima
	const textPossibleRef = useRef ? ref : noRef; // Obtiene la mejor compression
	const preContent = Number(useRef).toString() + textPossibleRef; // añade un bit con el tipo de compression
	const content = preContent + '0'.repeat(8 - (preContent.length % 8)); // rellena el binario para completar el ultimo byte
	const buffer = [];

	for (let i = 0; i < content.length; i += 8) {
		const chunk = content.slice(i, i + 8);
		buffer.push(parseInt(chunk, 2));
	}
	return new Uint8Array(buffer);
}
/**
 * @param {Uint8Array}buffer@returns {string}
 * Descomprime el binario generado por la funcion {@linkcode compress} */
export function uncompress(buffer) {
	let binChunks = '';
	let index = 0;

	// Convertir el buffer a binario de manera incremental
	while (index < buffer.length) {
		binChunks += buffer[index].toString(2).padStart(8, '0');
		index++;
	}
	const bin = binChunks; // Concatenar todo al final para evitar uniones repetidas
	const isRefCode = bin[0] === '1';

	// Procesar binario y manejar la descompresión según el tipo
	const textWithPossibleRefCode = AgaBin.uncompress(bin.slice(1));
	return isRefCode ? AgaRef.uncompress(textWithPossibleRefCode) : textWithPossibleRefCode;
}
