; Multiplication 5 x 6 = 30, as 5 x 4 + 5 x 2:
;
;   1. 5 x 4 by doubling twice (4 = 2 x 2): x + x is one "add", with B = A.
;   2. the remaining 5 x 2 by the loop of repeated additions, run 2 times.
;
; For another multiplier m, write it as 2^k + r (2^k the largest power of 2
; not above m): double k times and run the loop r times (no loop if r = 0).
;
; Doubling: "load b, a" then "add a" gives A = C = 2A; the last doubling is
; "add b" instead, so the result lands in B, where the loop adds to it.
;
; The loop:   A = 4 (5 - 1: the carry adds the other 1)   B = result   D = counter
; "add b" is B = C = A + B + carry. Only A goes through dec, so the counter
; visits A and A gets its 4 back afterwards (a load does not change the flags).
; No clc in the loop: the carry is always what the next ALU operation needs.
;   - dec leaves carry = 1 (no borrow: the counter is at least 1), so
;     "add b" adds 4 + 1 = 5; "sec" sets it for the first turn.
;   - add leaves carry = 0 (no overflow), so dec subtracts exactly 1.
; dec sets the zero flag when the counter reaches 0, and jnz stops jumping back.
;
; npm run asm -- programs/multiplicacao.asm public/program-asm.json

        ; 1. 5 x 4
        load a, 5       ; A = 5
        clc             ; (the carry would be added to the sums)
        load b, a
        add a           ; A = C = 5 + 5 = 10       (5 x 2)
        load b, a
        add b           ; B = C = 10 + 10 = 20     (5 x 4)

        ; 2. + 5 x 2
        load a, 4       ; A = 5 - 1
        load d, 2       ; counter = 2
        sec             ; the 1 of the first "add b"

loop:   add b           ; result = C = result + 4 + carry (1) = result + 5
        load a, d       ; A = counter
        dec d           ; counter = C = counter - 1 + carry (0)   (zero = 1 at 0; carry = 1)
        load a, 4       ; A = 4 again
        jnz loop        ; repeat while the counter is not 0

        load c, b       ; C = 30 (on the display)
        halt
