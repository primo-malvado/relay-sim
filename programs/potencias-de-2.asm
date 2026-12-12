; Powers of 2: a single lit bit walks across the C lamps
; (2, 4, 8, 16, 32, 64, 128) and finally falls into the carry.
;
; A starts at 1. Each turn C = A + A doubles it, which shifts the bit one
; position to the left. 128 + 128 = 256 does not fit in 8 bits: C becomes 0,
; the carry lamp lights up and jnc stops jumping back.
;
; npm run asm -- programs/potencias-de-2.asm public/program-asm.json

        load a, 1       ; A = 1
loop:   load b, a       ; B = A
        add             ; C = A + A (+ carry, which stays 0 until the overflow)
        load a, c       ; A = C
        jnc loop        ; repeat while the bit is still inside the 8 bits
        halt            ; 128 + 128 = 256: C = 0 and carry = 1
