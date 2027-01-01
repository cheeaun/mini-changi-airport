// Share one offline campus build between the geometry and stack checks.
import { campus } from '../src/campus.js'

let world
export function sharedCampus() {
  return (world ??= campus())
}
