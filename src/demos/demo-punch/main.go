// Dumps the aim punch a demo recorded for each player as CSV.
// One row per shot for a CS2 demo and one row per frame while the punch moves for a CS:GO demo.
// See docs/demo-checks.md.
//
// go run . <demo.dem> > shots.csv
package main

import (
	"encoding/csv"
	"fmt"
	"os"
	"strconv"

	"github.com/golang/geo/r3"
	dem "github.com/markus-wa/demoinfocs-golang/v4/pkg/demoinfocs"
	"github.com/markus-wa/demoinfocs-golang/v4/pkg/demoinfocs/events"
	"github.com/markus-wa/demoinfocs-golang/v4/pkg/demoinfocs/msgs2"
	"github.com/markus-wa/demoinfocs-golang/v4/pkg/demoinfocs/sendtables"
)

var (
	f = func(v float32) string { return strconv.FormatFloat(float64(v), 'g', -1, 32) }
	i = func(v int64) string { return strconv.FormatInt(v, 10) }
	b = func(v bool) string { return strconv.FormatBool(v) }
)

func main() {
	if len(os.Args) != 2 {
		fmt.Fprintln(os.Stderr, "usage: demo-punch <demo.dem>")
		os.Exit(1)
	}

	file, err := os.Open(os.Args[1])
	if err != nil {
		panic(err)
	}
	defer file.Close()

	out := csv.NewWriter(os.Stdout)
	defer out.Flush()

	parser := dem.NewParser(file)
	defer parser.Close()

	header, err := parser.ParseHeader()
	if err != nil {
		panic(err)
	}
	dump := dumpCs2
	if header.Filestamp == "HL2DEMO" {
		dump = dumpCsgo
	}
	finish := dump(parser, out)

	if err := parser.ParseToEnd(); err != nil {
		fmt.Fprintln(os.Stderr, "parse error:", err)
	}
	finish()
}

func dumpCs2(parser dem.Parser, out *csv.Writer) func() {
	out.Write([]string{
		"tick", "player", "item_def_index", "recoil_index", "mode", "scoped", "in_air",
		"angle_pitch", "angle_yaw", "has_extra", "attack_tick", "attack_frac",
		"punch_pitch", "punch_yaw", "punch_roll", "render_tick", "render_frac",
	})

	count, withExtra := 0, 0
	parser.RegisterNetMessageHandler(func(m *msgs2.CMsgTEFireBullets) {
		count++
		extra := m.GetExtra()
		row := []string{
			i(int64(m.GetTick())), i(int64(m.GetPlayer())), i(int64(m.GetItemDefIndex())), f(m.GetRecoilIndex()),
			i(int64(m.GetMode())), b(m.GetPlayerScoped()), b(m.GetPlayerInair()),
			f(m.GetAngles().GetX()), f(m.GetAngles().GetY()), b(extra != nil),
		}
		if extra != nil {
			withExtra++
			punch := extra.GetAimPunch()
			row = append(row,
				i(int64(extra.GetAttackTickCount())), f(extra.GetAttackTickFrac()),
				f(punch.GetX()), f(punch.GetY()), f(punch.GetZ()),
				i(int64(extra.GetRenderTickCount())), f(extra.GetRenderTickFrac()),
			)
		} else {
			row = append(row, "", "", "", "", "", "", "")
		}
		out.Write(row)
	})

	return func() {
		fmt.Fprintf(os.Stderr, "%d shots, %d with extra\n", count, withExtra)
	}
}

// One row per player per demo frame while the punch is moving, plus the
// frame before it started, so every kick has the state it started from.
func dumpCsgo(parser dem.Parser, out *csv.Writer) func() {
	out.Write([]string{
		"tick", "tickrate", "tickbase", "player", "item_def_index", "recoil_index", "silencer", "burst",
		"zoom", "fired", "hurt", "on_ground", "punch_pitch", "punch_yaw", "vel_pitch", "vel_yaw",
	})

	fired := map[int]int{} // shots since the previous frame, by player entity
	hurt := map[int]int{}
	parser.RegisterEventHandler(func(e events.WeaponFire) {
		if e.Shooter != nil && e.Shooter.Entity != nil {
			fired[e.Shooter.Entity.ID()]++
		}
	})

	parser.RegisterEventHandler(func(e events.PlayerHurt) {
		if e.Player != nil && e.Player.Entity != nil {
			hurt[e.Player.Entity.ID()]++
		}
	})

	prop := func(entity sendtables.Entity, names ...string) (sendtables.PropertyValue, bool) {
		for _, name := range names {
			if value, ok := entity.PropertyValue(name); ok {
				return value, true
			}
		}
		return sendtables.PropertyValue{}, false
	}

	rows, frames := 0, 0
	moving := map[int]bool{}
	previous := map[int][]string{}
	parser.RegisterEventHandler(func(events.FrameDone) {
		frames++
		for _, player := range parser.GameState().Participants().Playing() {
			entity := player.Entity
			if entity == nil || !player.IsAlive() {
				continue
			}
			id := entity.ID()
			punch := entity.PropertyValueMust("localdata.m_Local.m_aimPunchAngle").R3Vec()
			velocity := entity.PropertyValueMust("localdata.m_Local.m_aimPunchAngleVel").R3Vec()

			itemDef, recoilIndex, silencer, burst, zoom := "", "", "", "", ""
			if weapon := player.ActiveWeapon(); weapon != nil && weapon.Entity != nil {
				if v, ok := prop(weapon.Entity, "m_AttributeManager.m_Item.m_iItemDefinitionIndex"); ok {
					itemDef = i(int64(v.Int()))
				}
				// Try the float first, because the index was an int until a 2016-ish update, and only the float keeps the
				// fraction it decays to between bursts.
				if v, ok := prop(weapon.Entity, "m_flRecoilIndex"); ok {
					recoilIndex = f(v.Float())
				} else if v, ok := prop(weapon.Entity, "m_iRecoilIndex"); ok {
					recoilIndex = i(int64(v.Int()))
				}
				if v, ok := prop(weapon.Entity, "m_bSilencerOn"); ok {
					silencer = b(v.Int() != 0)
				}
				if v, ok := prop(weapon.Entity, "m_bBurstMode"); ok {
					burst = b(v.Int() != 0)
				}
				if v, ok := prop(weapon.Entity, "m_zoomLevel"); ok {
					zoom = i(int64(v.Int()))
				}
			}

			row := []string{
				i(int64(parser.GameState().IngameTick())), strconv.FormatFloat(parser.TickRate(), 'g', -1, 64),
				i(int64(entity.PropertyValueMust("localdata.m_nTickBase").Int())), i(int64(id)),
				itemDef, recoilIndex, silencer, burst, zoom, i(int64(fired[id])), i(int64(hurt[id])),
				b(player.Flags().OnGround()),
				f(float32(punch.X)), f(float32(punch.Y)), f(float32(velocity.X)), f(float32(velocity.Y)),
			}
			now := punch != (r3.Vector{}) || velocity != (r3.Vector{}) || fired[id] > 0 || hurt[id] > 0
			if now || moving[id] {
				if !moving[id] && previous[id] != nil {
					out.Write(previous[id])
					rows++
				}
				out.Write(row)
				rows++
			}
			moving[id] = now
			previous[id] = row
			fired[id], hurt[id] = 0, 0
		}
	})

	return func() {
		fmt.Fprintf(os.Stderr, "CS:GO demo, %g tick: %d rows over %d frames\n", parser.TickRate(), rows, frames)
	}
}
