/**
 * Calculates Euclidean distance between two vectors.
 * A distance of 0 means and identical vector.
 * Typically a distance of < 0.6 is considered a match.
 */
export function euclideanDistance(v1: number[], v2: number[]): number {
    if (v1.length !== v2.length) return 1;
    let sum = 0;
    for (let i = 0; i < v1.length; i++) {
        sum += Math.pow(v1[i] - v2[i], 2);
    }
    return Math.sqrt(sum);
}

/**
 * Checks if a set of new descriptors matches any existing user's descriptors.
 * Threshold 0.55-0.6 is common.
 */
export function isDuplicateFace(newDescriptors: number[][], existingDescriptors: number[][], threshold: number = 0.55): boolean {
    for (const existing of existingDescriptors) {
        for (const current of newDescriptors) {
            const dist = euclideanDistance(existing, current);
            if (dist < threshold) return true;
        }
    }
    return false;
}
