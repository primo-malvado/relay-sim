; Fibonacci: C goes through 1, 2, 3, 5, 8, 13, 21, 34, 55, 89, 144, 233
; and the program stops when the next number no longer fits in 8 bits.
;
; A and B hold the last two numbers (A starts at 0). Each turn of the loop
; adds them and shifts them along: A = B, B = C. When the sum overflows,
; the ALU sets the carry and jnc stops jumping back.
;
; The overflowed sum (233 + 144 = 377, which leaves 121 in C) is not shown:
; by then A = B holds 233, the last number that fits, and it is copied
; back into C before the halt.
;
; npm run asm -- programs/fibonacci.asm public/program-asm.json

        load b, 1       ; A = 0, B = 1
loop:   add             ; C = A + B (+ carry, which stays 0 until the overflow)
        load a, b       ; A = B
        load b, c       ; B = C
        jnc loop        ; repeat while the sum fits in 8 bits
        load c, a       ; overflow: C = 121, but A = 233, the last valid number
        halt            ; C = 233 and carry = 1
